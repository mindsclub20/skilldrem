-- Read-only verification for 20261125120000_profile_admin_guard.sql.
-- Run after applying the migration. This block reads PostgreSQL catalogs only.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    WHERE p.oid = 'public.guard_profile_admin_flag()'::regprocedure
      AND NOT p.prosecdef
      AND EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS settings(setting)
        WHERE settings.setting = 'search_path=pg_catalog, pg_temp'
      )
  ) THEN
    RAISE EXCEPTION
      'Profile admin guard function is missing, SECURITY DEFINER, or has an unsafe search_path';
  END IF;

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
    RAISE EXCEPTION
      'Profile admin guard trigger is missing, disabled, conditional, or incorrectly attached';
  END IF;
END
$$;
