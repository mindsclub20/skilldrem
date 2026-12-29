import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationUrl = new URL(
  "../../../supabase/migrations/20261125120001_revoke_client_trigger_privileges.sql",
  import.meta.url
);
const verificationUrl = new URL(
  "../../../supabase/tests/client_trigger_privileges.sql",
  import.meta.url
);

const migration = existsSync(migrationUrl)
  ? readFileSync(migrationUrl, "utf8")
  : "";
const verification = existsSync(verificationUrl)
  ? readFileSync(verificationUrl, "utf8")
  : "";

describe("client trigger privilege hardening migration", () => {
  it("revokes trigger creation from anon and authenticated on existing public tables", () => {
    expect(migration).toMatch(
      /REVOKE\s+TRIGGER\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+public\s+FROM\s+anon\s*,\s*authenticated/i
    );
  });

  it("removes future public-table trigger grants from postgres-owned objects only", () => {
    expect(migration).toMatch(
      /ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+postgres\s+IN\s+SCHEMA\s+public\s+REVOKE\s+TRIGGER\s+ON\s+TABLES\s+FROM\s+anon\s*,\s*authenticated/i
    );
    expect(migration).not.toMatch(
      /ALTER\s+DEFAULT\s+PRIVILEGES\s+FOR\s+ROLE\s+supabase_admin/i
    );
  });

  it("documents Supabase-managed supabase_admin defaults as non-revocable by postgres", () => {
    expect(migration).toMatch(/supabase_admin[\s\S]*cannot be changed by postgres/i);
    expect(verification).toContain("supabase_admin");
    expect(verification).toContain("RAISE NOTICE");
    expect(verification).toMatch(/d\.defaclrole\s*=\s*'postgres'::regrole/i);
  });

  it("limits this migration to trigger privileges rather than revoking normal CRUD access", () => {
    expect(migration).not.toMatch(/REVOKE\s+ALL\s+ON\s+ALL\s+TABLES/i);
    expect(migration).not.toMatch(/REVOKE\s+(SELECT|INSERT|UPDATE|DELETE)\b/i);
  });

  it("provides a read-only verifier for effective and default trigger privileges", () => {
    expect(verification).toContain("has_table_privilege");
    expect(verification).toContain("aclexplode");
    expect(verification).toContain("privilege_type = 'TRIGGER'");
    expect(verification).toContain("RAISE EXCEPTION");
  });

  it("checks global and public default ACLs, including roles inherited by client roles", () => {
    expect(verification).toMatch(/LEFT JOIN pg_namespace n ON n\.oid = d\.defaclnamespace/i);
    expect(verification).toMatch(/d\.defaclnamespace = 0 OR n\.nspname = 'public'/i);
    expect(verification).toContain("pg_has_role('anon', grantee_role.oid, 'USAGE')");
    expect(verification).toContain("pg_has_role('authenticated', grantee_role.oid, 'USAGE')");
  });
});
