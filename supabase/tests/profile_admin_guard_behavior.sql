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

-- Authenticated users must not set or promote the administrator flag.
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

-- A trusted service role may create an administrator profile.
RESET ROLE;
SET LOCAL ROLE service_role;
INSERT INTO public.profiles (id, full_name, is_admin)
VALUES ('00000000-0000-0000-0000-000000000003', 'Service-managed admin', true);

-- Authenticated users must not revoke an existing administrator flag.
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
  rejected boolean := false;
BEGIN
  BEGIN
    UPDATE public.profiles
    SET is_admin = false
    WHERE id = '00000000-0000-0000-0000-000000000003';
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := true;
  END;

  IF NOT rejected THEN
    RAISE EXCEPTION 'authenticated UPDATE demoting an administrator was not rejected';
  END IF;
END;
$test$;

-- The anonymous API role is also untrusted, even if table grants are broad.
RESET ROLE;
SET LOCAL ROLE anon;
INSERT INTO public.profiles (id, full_name)
VALUES ('00000000-0000-0000-0000-000000000006', 'Anonymous profile');

DO $test$
DECLARE
  rejected boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.profiles (id, full_name, is_admin)
    VALUES ('00000000-0000-0000-0000-000000000007', 'Anonymous admin', true);
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := true;
  END;

  IF NOT rejected THEN
    RAISE EXCEPTION 'anon INSERT with is_admin=true was not rejected';
  END IF;
END;
$test$;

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
    RAISE EXCEPTION 'anon UPDATE promoting is_admin was not rejected';
  END IF;
END;
$test$;

DO $test$
DECLARE
  rejected boolean := false;
BEGIN
  BEGIN
    UPDATE public.profiles
    SET is_admin = false
    WHERE id = '00000000-0000-0000-0000-000000000003';
  EXCEPTION WHEN insufficient_privilege THEN
    rejected := true;
  END;

  IF NOT rejected THEN
    RAISE EXCEPTION 'anon UPDATE demoting an administrator was not rejected';
  END IF;
END;
$test$;

-- Trusted roles remain able to manage the flag.
RESET ROLE;
SET LOCAL ROLE service_role;
UPDATE public.profiles
SET is_admin = false
WHERE id = '00000000-0000-0000-0000-000000000003';

RESET ROLE;
SET LOCAL ROLE supabase_admin;
INSERT INTO public.profiles (id, full_name, is_admin)
VALUES ('00000000-0000-0000-0000-000000000004', 'Database-managed admin', true);

RESET ROLE;
INSERT INTO public.profiles (id, full_name, is_admin)
VALUES ('00000000-0000-0000-0000-000000000005', 'Postgres-managed admin', true);

ROLLBACK;
