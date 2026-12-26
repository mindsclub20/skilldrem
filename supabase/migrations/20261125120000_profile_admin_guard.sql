-- Standalone P0 mitigation for the live profiles.is_admin self-update path.
-- This migration is independent of Authgear and safe to apply before the
-- larger Authgear migration. It changes only the profile guard function/trigger.

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_profile_admin_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $guard$
BEGIN
  -- Only trusted database/server roles may grant or revoke administrator status.
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  -- A client must not create an administrator profile.
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_admin, false) THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'is_admin can only be granted by a trusted administrator';
    END IF;

    RETURN NEW;
  END IF;

  -- A client must not change the administrator flag on an existing profile.
  IF NEW.is_admin IS DISTINCT FROM OLD.is_admin THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'is_admin can only be changed by a trusted administrator';
  END IF;

  RETURN NEW;
END;
$guard$;

DROP TRIGGER IF EXISTS guard_profile_admin_flag ON public.profiles;

CREATE TRIGGER guard_profile_admin_flag
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.guard_profile_admin_flag();

COMMIT;
