-- Remove client ability to add arbitrary triggers to exposed public relations.
-- This is a standalone least-privilege follow-up to the profile-admin guard.
-- Existing triggers continue to run; only future trigger creation is restricted.

BEGIN;

REVOKE TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRIGGER ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE TRIGGER ON TABLES FROM anon, authenticated;

COMMIT;
