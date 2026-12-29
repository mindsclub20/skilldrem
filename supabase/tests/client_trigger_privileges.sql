-- Read-only verification for 20261125120001_revoke_client_trigger_privileges.sql.
-- This script inspects PostgreSQL catalogs and effective privileges only.
--
-- Supabase manages the supabase_admin default ACLs. PostgreSQL does not allow
-- the postgres role to alter them; they apply only to objects created by
-- supabase_admin (primarily extension objects). Report those grants as an
-- informational platform exception rather than failing this application-table
-- verifier. See:
-- https://supabase.com/kb/troubleshooting/cant-change-the-default-privileges-of-supabase_admin-in-the-public-schema-448af9.

DO $$
DECLARE
  offending_relation text;
BEGIN
  SELECT format('%I.%I', n.nspname, c.relname)
    INTO offending_relation
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN (VALUES ('anon'::name), ('authenticated'::name)) AS client_roles(role_name)
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
    AND has_table_privilege(client_roles.role_name, c.oid, 'TRIGGER')
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION
      'Client role retains TRIGGER privilege on public relation %',
      offending_relation;
  END IF;

  -- Global default ACLs also affect future public tables. A schema-specific
  -- REVOKE cannot cancel a privilege inherited from a global default ACL.
  -- Check defaults controlled by postgres and fail closed if a global or
  -- public-schema grant still reaches a client role.
  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    WHERE d.defaclrole = 'postgres'::regrole
      AND d.defaclobjtype = 'r'
      AND (d.defaclnamespace = 0 OR n.nspname = 'public')
      AND acl.privilege_type = 'TRIGGER'
      AND (
        acl.grantee = 0
        OR EXISTS (
          SELECT 1
          FROM pg_roles grantee_role
          WHERE grantee_role.oid = acl.grantee
            AND (
              grantee_role.rolname IN ('anon', 'authenticated')
              OR pg_has_role('anon', grantee_role.oid, 'USAGE')
              OR pg_has_role('authenticated', grantee_role.oid, 'USAGE')
            )
        )
      )
  ) THEN
    RAISE EXCEPTION
      'A global or public-schema default table ACL owned by postgres grants TRIGGER to PUBLIC or a role inherited by anon/authenticated';
  END IF;

  -- This notice is expected on Supabase projects with the standard
  -- supabase_admin defaults. These ACLs cannot be changed by postgres.
  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    WHERE d.defaclrole = 'supabase_admin'::regrole
      AND d.defaclobjtype = 'r'
      AND (d.defaclnamespace = 0 OR n.nspname = 'public')
      AND acl.privilege_type = 'TRIGGER'
      AND (
        acl.grantee = 0
        OR EXISTS (
          SELECT 1
          FROM pg_roles grantee_role
          WHERE grantee_role.oid = acl.grantee
            AND (
              grantee_role.rolname IN ('anon', 'authenticated')
              OR pg_has_role('anon', grantee_role.oid, 'USAGE')
              OR pg_has_role('authenticated', grantee_role.oid, 'USAGE')
            )
        )
      )
  ) THEN
    RAISE NOTICE
      'Supabase-managed supabase_admin default TRIGGER grants remain; postgres cannot change these defaults. They apply only to objects created by supabase_admin.';
  END IF;
END
$$;
