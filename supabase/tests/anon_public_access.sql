-- Run only after applying all Authgear migrations in order:
--   20261126120000_authgear_primary_auth.sql
--   20261126130000_atomic_roadmap_save.sql
--   20261210120000_authgear_atomic_roadmap_progress.sql
-- Read-only post-migration verification. Raises if anon retains broad grants
-- or can read columns outside the published journeys/resources/milestones projections.
DO $$
DECLARE
  table_record record;
  sequence_record record;
  column_record record;
  policy_record record;
BEGIN
  -- The identity-link RPC is SECURITY DEFINER. Require a minimal trusted path.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    WHERE p.oid = 'public.link_authgear_identity()'::regprocedure
      AND p.prosecdef
      AND EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS settings(setting)
        WHERE setting = 'search_path=pg_catalog, pg_temp'
      )
  ) THEN
    RAISE EXCEPTION 'Authgear identity-link SECURITY DEFINER function has an unsafe search_path';
  END IF;
  -- A SECURITY DEFINER identity linker must not be owned by an API role.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    WHERE p.oid = 'public.link_authgear_identity()'::regprocedure
      AND p.prosecdef
      AND NOT EXISTS (
        SELECT 1
        FROM pg_roles owner_role
        WHERE owner_role.oid = p.proowner
          AND owner_role.rolname IN ('anon', 'authenticated', 'service_role')
      )
  ) THEN
    RAISE EXCEPTION 'Authgear identity-link SECURITY DEFINER function has an unsafe owner';
  END IF;
 
  -- Verify the profile-admin trigger function uses a trusted search_path.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    WHERE p.oid = 'public.guard_profile_admin_flag()'::regprocedure
      AND NOT p.prosecdef
      AND EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS settings(setting)
        WHERE setting = 'search_path=pg_catalog, pg_temp'
      )
  ) THEN
    RAISE EXCEPTION 'Profile admin trigger function has an unsafe security mode or search_path';
  END IF;


  -- Verify the profile-admin guard is installed and enabled on public.profiles.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgname = 'guard_profile_admin_flag'
      AND t.tgrelid = 'public.profiles'::regclass
      AND t.tgfoid = 'public.guard_profile_admin_flag()'::regprocedure
      AND NOT t.tgisinternal
      AND t.tgenabled IN ('O', 'A')
      AND t.tgqual IS NULL
      AND cardinality(t.tgattr) = 0
      AND (t.tgtype & 1) = 1
      AND (t.tgtype & 2) = 2
      AND (t.tgtype & 4) = 4
      AND (t.tgtype & 16) = 16
  ) THEN
    RAISE EXCEPTION 'Profile admin guard trigger is missing, disabled, or incorrectly attached';
  END IF;

  -- No public SECURITY DEFINER routine may be owned by an API role.
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles owner_role ON owner_role.oid = p.proowner
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')
      AND p.prosecdef
      AND owner_role.rolname IN ('anon', 'authenticated', 'service_role')
  ) THEN
    RAISE EXCEPTION 'Public SECURITY DEFINER routine has an unsafe owner';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS is disabled on one or more public tables';
  END IF;

  -- Require an Authgear-only restrictive policy on every application table.
  -- Both USING and WITH CHECK must validate issuer, client and verified email.
  FOR policy_record IN
    SELECT expected.table_name, expected.policy_name
    FROM (VALUES
      ('profiles', 'authgear_only_profiles'),
      ('user_preferences', 'authgear_only_user_preferences'),
      ('user_journeys', 'authgear_only_user_journeys'),
      ('ai_sessions', 'authgear_only_ai_sessions'),
      ('user_milestone_progress', 'authgear_only_user_milestone_progress'),
      ('journeys', 'authgear_only_journeys'),
      ('milestones', 'authgear_only_milestones'),
      ('resources', 'authgear_only_resources')
    ) AS expected(table_name, policy_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = policy_record.table_name
        AND policyname = policy_record.policy_name
        AND permissive = 'RESTRICTIVE'
        AND roles = ARRAY['authenticated']::name[]
        AND cmd = 'ALL'
        AND position(
          'https://hazard-vaa5a1.authgear.cloud' IN COALESCE(qual, '')
        ) > 0
        AND position(
          'dc6d6ab3e7130ca5' IN COALESCE(qual, '')
        ) > 0
        AND position(
          'https://authgear.com/claims/user/is_verified' IN COALESCE(qual, '')
        ) > 0
        AND position(
          'https://hazard-vaa5a1.authgear.cloud' IN COALESCE(with_check, '')
        ) > 0
        AND position(
          'dc6d6ab3e7130ca5' IN COALESCE(with_check, '')
        ) > 0
        AND position(
          'https://authgear.com/claims/user/is_verified' IN COALESCE(with_check, '')
        ) > 0
    ) THEN
      RAISE EXCEPTION
        'Authgear restrictive identity policy % is missing or misconfigured',
        policy_record.policy_name;
    END IF;
  END LOOP;

  FOR table_record IN
    SELECT c.oid AS relation_oid,
           c.relname AS table_name,
           format('%I.%I', n.nspname, c.relname) AS relation
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  LOOP
    IF has_table_privilege('anon', table_record.relation_oid, 'INSERT')
      OR has_table_privilege('anon', table_record.relation_oid, 'UPDATE')
      OR has_table_privilege('anon', table_record.relation_oid, 'DELETE')
      OR has_table_privilege('anon', table_record.relation_oid, 'TRUNCATE')
      OR has_table_privilege('anon', table_record.relation_oid, 'REFERENCES')
      OR has_table_privilege('anon', table_record.relation_oid, 'TRIGGER')
      OR has_table_privilege('anon', table_record.relation_oid, 'MAINTAIN') THEN
      RAISE EXCEPTION 'anon retains a write or maintenance privilege on public relation %', table_record.relation;
    END IF;

    IF has_table_privilege('authenticated', table_record.relation_oid, 'TRUNCATE')
      OR has_table_privilege('authenticated', table_record.relation_oid, 'REFERENCES')
      OR has_table_privilege('authenticated', table_record.relation_oid, 'TRIGGER')
      OR has_table_privilege('authenticated', table_record.relation_oid, 'MAINTAIN') THEN
      RAISE EXCEPTION 'authenticated retains a table-level privilege that bypasses row-level controls on public relation %', table_record.relation;
    END IF;

    IF table_record.table_name NOT IN ('journeys', 'resources', 'milestones')
      AND has_table_privilege('anon', table_record.relation_oid, 'SELECT') THEN
      RAISE EXCEPTION 'anon retains table-level SELECT on private public relation %', table_record.relation;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND a.attnum > 0
      AND NOT a.attisdropped
      AND (
        (
          c.relname NOT IN ('journeys', 'resources', 'milestones')
          AND (
            has_column_privilege('anon', c.oid, a.attnum, 'SELECT')
            OR has_column_privilege('anon', c.oid, a.attnum, 'INSERT')
            OR has_column_privilege('anon', c.oid, a.attnum, 'UPDATE')
            OR has_column_privilege('anon', c.oid, a.attnum, 'REFERENCES')
          )
        )
        OR (
          c.relname = 'journeys'
          AND (
            has_column_privilege('anon', c.oid, a.attnum, 'INSERT')
            OR has_column_privilege('anon', c.oid, a.attnum, 'UPDATE')
            OR has_column_privilege('anon', c.oid, a.attnum, 'REFERENCES')
            OR (
              a.attname NOT IN (
                'id', 'slug', 'title', 'description', 'category', 'difficulty',
                'target_outcome', 'estimated_hours', 'is_published', 'is_featured',
                'cover_image_url'
              )
              AND has_column_privilege('anon', c.oid, a.attnum, 'SELECT')
            )
          )
        )
        OR (
          c.relname = 'resources'
          AND (
            has_column_privilege('anon', c.oid, a.attnum, 'INSERT')
            OR has_column_privilege('anon', c.oid, a.attnum, 'UPDATE')
            OR has_column_privilege('anon', c.oid, a.attnum, 'REFERENCES')
            OR (
              a.attname NOT IN (
                'id', 'title', 'description', 'url', 'resource_type', 'provider',
                'language', 'pricing_type', 'difficulty', 'duration_hours',
                'has_certificate', 'quality_score', 'is_published'
              )
              AND has_column_privilege('anon', c.oid, a.attnum, 'SELECT')
            )
          )
        )
        OR (
          c.relname = 'milestones'
          AND (
            has_column_privilege('anon', c.oid, a.attnum, 'INSERT')
            OR has_column_privilege('anon', c.oid, a.attnum, 'UPDATE')
            OR has_column_privilege('anon', c.oid, a.attnum, 'REFERENCES')
            OR (
              a.attname NOT IN (
                'id', 'journey_id', 'title', 'description', 'position',
                'node_type', 'estimated_hours'
              )
              AND has_column_privilege('anon', c.oid, a.attnum, 'SELECT')
            )
          )
        )
      )
  ) THEN
    RAISE EXCEPTION 'anon retains an unapproved column-level privilege on a public relation';
  END IF;

  FOR sequence_record IN
    SELECT format('%I.%I', n.nspname, c.relname) AS relation
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'S'
  LOOP
    IF has_sequence_privilege('anon', sequence_record.relation, 'USAGE')
      OR has_sequence_privilege('anon', sequence_record.relation, 'SELECT')
      OR has_sequence_privilege('anon', sequence_record.relation, 'UPDATE') THEN
      RAISE EXCEPTION 'anon retains a privilege on public sequence %', sequence_record.relation;
    END IF;

    IF has_sequence_privilege('authenticated', sequence_record.relation, 'USAGE')
      OR has_sequence_privilege('authenticated', sequence_record.relation, 'SELECT')
      OR has_sequence_privilege('authenticated', sequence_record.relation, 'UPDATE') THEN
      RAISE EXCEPTION 'authenticated retains an unapproved privilege on public sequence %', sequence_record.relation;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p', 'a', 'w')
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'anon retains EXECUTE on a public-schema function';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p', 'a', 'w')
      AND acl.grantee = 0
      AND acl.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'PUBLIC retains EXECUTE on a public-schema routine';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p', 'a', 'w')
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND p.oid NOT IN (
        'public.link_authgear_identity()'::regprocedure,
        'public.create_authgear_journey(jsonb, jsonb)'::regprocedure,
        'public.set_authgear_roadmap_progress(uuid, jsonb)'::regprocedure
      )
  ) THEN
    RAISE EXCEPTION 'authenticated retains EXECUTE on an unapproved public-schema function';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.link_authgear_identity()'::regprocedure,
    'EXECUTE'
  )
  OR NOT has_function_privilege(
    'authenticated',
    'public.create_authgear_journey(jsonb, jsonb)'::regprocedure,
    'EXECUTE'
  )
  OR NOT has_function_privilege(
    'authenticated',
    'public.set_authgear_roadmap_progress(uuid, jsonb)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'authenticated cannot execute a required Authgear RPC';
  END IF;

  -- Inspect every object owner: a new owner must not reintroduce unsafe defaults.
  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) acl
    WHERE d.defaclnamespace IN (0::oid, 'public'::regnamespace)
      AND d.defaclobjtype IN ('r', 'S', 'f')
      AND acl.grantee = 'anon'::regrole
  ) THEN
    RAISE EXCEPTION 'anon retains default privileges on public-schema objects';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) acl
    WHERE d.defaclnamespace IN (0::oid, 'public'::regnamespace)
      AND d.defaclobjtype = 'r'
      AND acl.grantee = 'authenticated'::regrole
      AND acl.privilege_type IN ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN')
  ) THEN
    RAISE EXCEPTION 'authenticated retains RLS-bypassing default table privileges';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) acl
    WHERE d.defaclnamespace IN (0::oid, 'public'::regnamespace)
      AND d.defaclobjtype = 'f'
      AND acl.grantee = 'authenticated'::regrole
      AND acl.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'authenticated retains default EXECUTE on public-schema functions';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) acl
    WHERE d.defaclnamespace IN (0::oid, 'public'::regnamespace)
      AND d.defaclobjtype = 'S'
      AND acl.grantee = 'authenticated'::regrole
  ) THEN
    RAISE EXCEPTION 'authenticated retains default privileges on public-schema sequences';
  END IF;

  FOR column_record IN
    SELECT unnest(ARRAY[
      'id', 'slug', 'title', 'description', 'category', 'difficulty',
      'target_outcome', 'estimated_hours', 'is_published', 'is_featured',
      'cover_image_url'
    ]) AS column_name
  LOOP
    IF NOT has_column_privilege('anon', 'public.journeys', column_record.column_name, 'SELECT') THEN
      RAISE EXCEPTION 'anon cannot read required public.journeys column %', column_record.column_name;
    END IF;
  END LOOP;

  FOR column_record IN
    SELECT unnest(ARRAY[
      'id', 'title', 'description', 'url', 'resource_type', 'provider',
      'language', 'pricing_type', 'difficulty', 'duration_hours',
      'has_certificate', 'quality_score', 'is_published'
    ]) AS column_name
  LOOP
    IF NOT has_column_privilege('anon', 'public.resources', column_record.column_name, 'SELECT') THEN
      RAISE EXCEPTION 'anon cannot read required public.resources column %', column_record.column_name;
    END IF;
  END LOOP;

  FOR column_record IN
    SELECT unnest(ARRAY[
      'id', 'journey_id', 'title', 'description', 'position',
      'node_type', 'estimated_hours'
    ]) AS column_name
  LOOP
    IF NOT has_column_privilege('anon', 'public.milestones', column_record.column_name, 'SELECT') THEN
      RAISE EXCEPTION 'anon cannot read required public.milestones column %', column_record.column_name;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'journeys'
      AND policyname = 'journeys_public_read_published'
      AND roles @> ARRAY['anon']::name[]
      AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'published journeys anon SELECT policy is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'journeys'
      AND policyname = 'journeys_read_published_or_owned'
      AND roles @> ARRAY['anon']::name[]
  ) THEN
    RAISE EXCEPTION 'owner-aware journey policy must not be assigned to anon';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'milestones'
      AND policyname = 'milestones_public_read_published'
      AND roles @> ARRAY['anon']::name[]
      AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'published milestones anon SELECT policy is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'milestones'
      AND policyname = 'milestones_read_accessible_journey'
      AND roles @> ARRAY['anon']::name[]
  ) THEN
    RAISE EXCEPTION 'owner-aware milestone policy must not be assigned to anon';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'resources'
      AND policyname = 'resources_public_read_published'
  ) THEN
    RAISE EXCEPTION 'legacy public resources policy remains';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'resources'
      AND policyname = 'resources_read_published'
      AND roles @> ARRAY['anon']::name[]
      AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'published resources anon SELECT policy is missing';
  END IF;
END
$$;
