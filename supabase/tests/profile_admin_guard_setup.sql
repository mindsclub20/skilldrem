-- Disposable PostgreSQL fixture for profile_admin_guard_behavior.sql.
-- This file is executed only against the ephemeral postgres:17.11 GitHub Actions
-- service container. It must never be pointed at the Skilldrem production DB.

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE supabase_admin NOLOGIN;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  full_name text,
  is_admin boolean NOT NULL DEFAULT false
);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, supabase_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles
  TO anon, authenticated, service_role, supabase_admin;
