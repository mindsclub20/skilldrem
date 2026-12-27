-- Read-only verification for 20261125120001_revoke_client_trigger_privileges.sql.
-- This script inspects PostgreSQL catalogs and effective privileges only.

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

  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    JOIN pg_namespace n ON n.oid = d.defaclnamespace
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    WHERE n.nspname = 'public'
      AND d.defaclobjtype = 'r'
      AND acl.privilege_type = 'TRIGGER'
      AND (
        acl.grantee = 0
        OR acl.grantee IN (
          SELECT r.oid
          FROM pg_roles r
          WHERE r.rolname IN ('anon', 'authenticated')
        )
      )
  ) THEN
    RAISE EXCEPTION
      'A public-schema default table ACL still grants TRIGGER to PUBLIC, anon, or authenticated';
  END IF;
END
$$;
