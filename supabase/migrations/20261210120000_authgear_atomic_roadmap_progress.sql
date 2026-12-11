-- Persist milestone completion and the enrollment aggregate in one transaction.
-- SECURITY INVOKER keeps the caller's RLS policies in force.
-- Apply only after Authgear third-party JWT and RLS configuration has been verified.

begin;

create function public.set_authgear_roadmap_progress(
  p_journey_id uuid,
  p_updates jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, auth, pg_temp
as $function$
declare
  v_user_id uuid;
  v_enrollment_id uuid;
  v_total integer;
  v_done integer;
  v_progress_percent integer;
  v_updated integer := 0;
  v_update jsonb;
  v_milestone_id uuid;
  v_position integer;
  v_completed boolean;
  v_now timestamptz := pg_catalog.now();
begin
  if auth.jwt() ->> 'iss' is distinct from 'https://hazard-vaa5a1.authgear.cloud' then
    raise exception 'Untrusted identity issuer' using errcode = '42501';
  end if;

  if auth.jwt() ->> 'client_id' is distinct from 'dc6d6ab3e7130ca5' then
    raise exception 'Untrusted Authgear client' using errcode = '42501';
  end if;

  if auth.jwt() ->> 'role' is distinct from 'authenticated' then
    raise exception 'Authenticated role required' using errcode = '42501';
  end if;

  if coalesce(auth.jwt() ->> 'https://authgear.com/claims/user/is_verified', 'false') <> 'true' then
    raise exception 'Verified Authgear identity required' using errcode = '42501';
  end if;

  begin
    v_user_id := nullif(auth.jwt() ->> 'sub', '')::uuid;
  exception
    when invalid_text_representation then
      raise exception 'Invalid Authgear subject' using errcode = '42501';
  end;

  if v_user_id is null or auth.uid() is distinct from v_user_id then
    raise exception 'Authgear subject does not match database identity' using errcode = '42501';
  end if;

  if p_journey_id is null then
    raise exception 'Journey ID is required' using errcode = '22023';
  end if;

  if p_updates is null or pg_catalog.jsonb_typeof(p_updates) is distinct from 'array' then
    raise exception 'Progress updates must be an array' using errcode = '22023';
  end if;

  if pg_catalog.jsonb_array_length(p_updates) < 1
     or pg_catalog.jsonb_array_length(p_updates) > 100 then
    raise exception 'Provide between 1 and 100 progress updates' using errcode = '22023';
  end if;

  -- Existing enrollments are user-scoped by RLS. A user without an enrollment
  -- may initialize progress only for a journey they own.
  select uj.id
    into v_enrollment_id
    from public.user_journeys uj
   where uj.user_id = v_user_id
     and uj.journey_id = p_journey_id
   for update;

  if v_enrollment_id is null then
    if not exists (
      select 1
        from public.journeys j
       where j.id = p_journey_id
         and j.created_by = v_user_id
    ) then
      raise exception 'Journey not found' using errcode = 'P0002';
    end if;

    insert into public.user_journeys (user_id, journey_id, status, progress_percent)
    values (v_user_id, p_journey_id, 'active', 0)
    on conflict (user_id, journey_id) do nothing;

    select uj.id
      into v_enrollment_id
      from public.user_journeys uj
     where uj.user_id = v_user_id
       and uj.journey_id = p_journey_id
     for update;
  end if;

  if v_enrollment_id is null then
    raise exception 'Unable to establish roadmap enrollment' using errcode = 'P0002';
  end if;

  select count(*)::integer
    into v_total
    from public.milestones m
   where m.journey_id = p_journey_id;

  if v_total < 1 then
    raise exception 'Journey has no accessible milestones' using errcode = 'P0002';
  end if;

  for v_update in
    select value from pg_catalog.jsonb_array_elements(p_updates)
  loop
    if pg_catalog.jsonb_typeof(v_update) is distinct from 'object' then
      raise exception 'Each progress update must be an object' using errcode = '22023';
    end if;

    if pg_catalog.jsonb_typeof(v_update -> 'completed') is distinct from 'boolean' then
      raise exception 'completed must be a boolean' using errcode = '22023';
    end if;

    v_completed := (v_update ->> 'completed')::boolean;
    v_milestone_id := null;
    v_position := null;

    if nullif(pg_catalog.btrim(v_update ->> 'milestone_id'), '') is not null then
      begin
        v_milestone_id := (v_update ->> 'milestone_id')::uuid;
      exception
        when invalid_text_representation then
          raise exception 'Invalid milestone ID' using errcode = '22023';
      end;

      if not exists (
        select 1
          from public.milestones m
         where m.id = v_milestone_id
           and m.journey_id = p_journey_id
      ) then
        raise exception 'Milestone does not belong to this journey' using errcode = 'P0002';
      end if;
    elsif pg_catalog.jsonb_typeof(v_update -> 'position') = 'number' then
      begin
        v_position := (v_update ->> 'position')::integer;
      exception
        when invalid_text_representation or numeric_value_out_of_range then
          raise exception 'Invalid milestone position' using errcode = '22023';
      end;

      if v_position < 0 then
        raise exception 'Milestone position must be non-negative' using errcode = '22023';
      end if;

      select m.id
        into v_milestone_id
        from public.milestones m
       where m.journey_id = p_journey_id
         and m.position = v_position;

      if v_milestone_id is null then
        raise exception 'Milestone position not found' using errcode = 'P0002';
      end if;
    else
      raise exception 'Each update requires a milestone ID or position' using errcode = '22023';
    end if;

    insert into public.user_milestone_progress (
      user_id,
      journey_id,
      milestone_id,
      completed,
      completed_at,
      updated_at
    )
    values (
      v_user_id,
      p_journey_id,
      v_milestone_id,
      v_completed,
      case when v_completed then v_now else null end,
      v_now
    )
    on conflict (user_id, milestone_id)
    do update set
      journey_id = excluded.journey_id,
      completed = excluded.completed,
      completed_at = excluded.completed_at,
      updated_at = excluded.updated_at;

    v_updated := v_updated + 1;
  end loop;

  select count(*)::integer
    into v_done
    from public.user_milestone_progress p
   where p.user_id = v_user_id
     and p.journey_id = p_journey_id
     and p.completed = true;

  v_progress_percent := pg_catalog.round((v_done::numeric / v_total::numeric) * 100)::integer;

  update public.user_journeys uj
     set progress_percent = v_progress_percent,
         updated_at = v_now
   where uj.user_id = v_user_id
     and uj.journey_id = p_journey_id;

  if not found then
    raise exception 'Roadmap enrollment was not updated' using errcode = 'P0002';
  end if;

  return pg_catalog.jsonb_build_object(
    'journey_id', p_journey_id,
    'updated', v_updated,
    'progress_percent', v_progress_percent,
    'done_count', v_done,
    'total_count', v_total
  );
end;
$function$;

revoke all on function public.set_authgear_roadmap_progress(uuid, jsonb) from public, anon;
grant execute on function public.set_authgear_roadmap_progress(uuid, jsonb) to authenticated;

commit;
