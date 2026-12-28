-- Remove client ability to add arbitrary triggers to exposed public relations.
-- This is a standalone least-privilege follow-up to the profile-admin guard.
-- Existing triggers continue to run; only future trigger creation is restricted.
--
-- Supabase-managed supabase_admin default privileges cannot be changed by postgres.
-- They apply only to objects created by supabase_admin (primarily extension objects).
-- See https://supabase.com/kb/troubleshooting/cant-change-the-default-privileges-of-supabase_admin-in-the-public-schema-448af9.

BEGIN;

REVOKE TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRIGGER ON TABLES FROM anon, authenticated;

COMMIT;
