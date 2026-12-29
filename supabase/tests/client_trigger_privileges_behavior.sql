-- Behavioral regression tests for the client trigger privilege migration.
-- Runs only against the disposable PostgreSQL fixture created by
-- client_trigger_privileges_setup.sql.

\set ON_ERROR_STOP on

DO $test$
DECLARE
  relation_name text;
  privilege_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['public.profiles', 'public.journeys'] LOOP
    IF has_table_privilege('anon', relation_name, 'TRIGGER') THEN
      RAISE EXCEPTION 'anon retains TRIGGER on % after migration', relation_name;
    END IF;

    IF has_table_privilege('authenticated', relation_name, 'TRIGGER') THEN
      RAISE EXCEPTION 'authenticated retains TRIGGER on % after migration', relation_name;
    END IF;
  END LOOP;

  -- This migration is deliberately narrow: ordinary CRUD access is unchanged.
  FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
    IF NOT has_table_privilege('authenticated', 'public.profiles', privilege_name) THEN
      RAISE EXCEPTION 'authenticated lost % on public.profiles', privilege_name;
    END IF;
  END LOOP;

  -- postgres-owned public tables must no longer receive client TRIGGER grants
  -- from their future-object defaults.
  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    WHERE d.defaclrole = 'postgres'::regrole
      AND d.defaclnamespace = 'public'::regnamespace
      AND d.defaclobjtype = 'r'
      AND acl.privilege_type = 'TRIGGER'
      AND acl.grantee IN ('anon'::regrole, 'authenticated'::regrole)
  ) THEN
    RAISE EXCEPTION 'postgres public-schema defaults still grant TRIGGER to client roles';
  END IF;

  -- Supabase-managed defaults are intentionally left untouched by this
  -- application migration and are surfaced as a NOTICE by the verifier.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    WHERE d.defaclrole = 'supabase_admin'::regrole
      AND d.defaclnamespace = 'public'::regnamespace
      AND d.defaclobjtype = 'r'
      AND acl.privilege_type = 'TRIGGER'
      AND acl.grantee IN ('anon'::regrole, 'authenticated'::regrole)
  ) THEN
    RAISE EXCEPTION 'expected Supabase-managed supabase_admin defaults were changed';
  END IF;
END
$test$;

-- A new table created by postgres after the migration must not inherit
-- client TRIGGER privileges.
CREATE TABLE public.post_migration_table (
  id uuid PRIMARY KEY
);

DO $test$
BEGIN
  IF has_table_privilege('anon', 'public.post_migration_table', 'TRIGGER') THEN
    RAISE EXCEPTION 'anon received TRIGGER on a new postgres-owned public table';
  END IF;

  IF has_table_privilege('authenticated', 'public.post_migration_table', 'TRIGGER') THEN
    RAISE EXCEPTION 'authenticated received TRIGGER on a new postgres-owned public table';
  END IF;
END
$test$;
