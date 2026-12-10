-- Read-only verification for the Authgear atomic roadmap-progress RPC.
-- Run after applying 20261210120000_authgear_atomic_roadmap_progress.sql
-- in a non-production validation database.

do $verification$
declare
  v_function oid := pg_catalog.to_regprocedure(
    'public.set_authgear_roadmap_progress(uuid,jsonb)'
  );
  v_security_definer boolean;
  v_definition text;
begin
  if v_function is null then
    raise exception 'Missing public.set_authgear_roadmap_progress(uuid,jsonb)';
  end if;

  select p.prosecdef, pg_catalog.pg_get_functiondef(p.oid)
    into v_security_definer, v_definition
    from pg_catalog.pg_proc p
   where p.oid = v_function;

  if v_security_definer then
    raise exception 'Progress RPC must remain SECURITY INVOKER';
  end if;

  if pg_catalog.has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'anon must not be able to execute the progress RPC';
  end if;

  if not pg_catalog.has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'authenticated must be able to execute the progress RPC';
  end if;

  if pg_catalog.position('https://hazard-vaa5a1.authgear.cloud' in v_definition) = 0
     or pg_catalog.position('dc6d6ab3e7130ca5' in v_definition) = 0
     or pg_catalog.position('https://authgear.com/claims/user/is_verified' in v_definition) = 0
     or pg_catalog.position('auth.uid()' in v_definition) = 0 then
    raise exception 'Progress RPC is missing one or more Authgear identity checks';
  end if;
end;
$verification$;
