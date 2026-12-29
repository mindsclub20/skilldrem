-- Behavioral regression tests for guard_profile_admin_flag().
-- Runs only against the disposable PostgreSQL fixture created by
-- profile_admin_guard_setup.sql. All test rows are rolled back.

\set ON_ERROR_STOP on

BEGIN;

-- Authenticated users may create and edit ordinary profile fields.
SET LOCAL ROLE authenticated;
INSERT INTO public.profiles (id, full_name)
VALUES ('00000000-0000-0000-0000-000000000001', 'Learner');

UPDATE public.profiles
SET full_name = 'Updated learner'
WHERE id = '00000000-0000-0000-0000-000000000001';

-- They must not create an administrator profile.
DO $test$
DECLARE
  rejected boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.profiles (id, full_name, is_admin)
    VALUES ('00000000-0000-0000-0000-000000000002', 'Untrusted insert', true);
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := true;
  END;

  IF NOT rejected THEN
    RAISE EXCEPTION 'authenticated INSERT with is_admin=true was not rejected';
  END IF;
END;
$test$;

-- They must not promote an existing profile.
DO $test$
DECLARE
  rejected boolean := false;
BEGIN
  BEGIN
    UPDATE public.profiles
    SET is_admin = true
    WHERE id = '00000000-0000-0000-0000-000000000001';
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := true;
  END;

  IF NOT rejected THEN
    RAISE EXCEPTION 'authenticated UPDATE promoting is_admin was not rejected';
  END IF;
END;
$test$;

-- A trusted service role may grant and revoke administrator status.
RESET ROLE;
SET LOCAL ROLE service_role;
INSERT INTO public.profiles (id, full_name, is_admin)
VALUES ('00000000-0000-0000-0000-000000000003', 'Service-managed admin', true);

UPDATE public.profiles
SET is_admin = false
WHERE id = '00000000-0000-0000-0000-000000000003';

-- Supabase's trusted database administrator role is also permitted.
RESET ROLE;
SET LOCAL ROLE supabase_admin;
INSERT INTO public.profiles (id, full_name, is_admin)
VALUES ('00000000-0000-0000-0000-000000000004', 'Database-managed admin', true);

-- The postgres migration owner remains trusted.
RESET ROLE;
INSERT INTO public.profiles (id, full_name, is_admin)
VALUES ('00000000-0000-0000-0000-000000000005', 'Postgres-managed admin', true);

ROLLBACK;
