-- Disposable PostgreSQL fixture for client_trigger_privileges_behavior.sql.
-- This file is executed only against the ephemeral postgres:17.11 GitHub Actions
-- service container. It must never be pointed at the Skilldrem production DB.

\set ON_ERROR_STOP on

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE supabase_admin NOLOGIN;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  full_name text
);

CREATE TABLE public.journeys (
  id uuid PRIMARY KEY,
  title text
);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, supabase_admin;
GRANT SELECT, INSERT, UPDATE, DELETE, TRIGGER
  ON ALL TABLES IN SCHEMA public TO anon, authenticated;

-- Model the current application-owned public-schema defaults.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT TRIGGER ON TABLES TO anon, authenticated;

-- Model the Supabase-managed defaults that the application migration must
-- report but must not attempt to change.
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  GRANT TRIGGER ON TABLES TO anon, authenticated;
