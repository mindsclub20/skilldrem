import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const primaryAuthMigration = readFileSync(
  new URL("../../../supabase/migrations/20261126120000_authgear_primary_auth.sql", import.meta.url),
  "utf8"
);
const atomicSaveMigration = readFileSync(
  new URL("../../../supabase/migrations/20261126130000_atomic_roadmap_save.sql", import.meta.url),
  "utf8"
);

const linkFunction =
  primaryAuthMigration.match(/create function public\.link_authgear_identity\(\)[\s\S]*?\$\$;/i)?.[0] ?? "";
const saveFunction =
  atomicSaveMigration.match(/create or replace function public\.create_authgear_journey\([\s\S]*?\$\$;/i)?.[0] ?? "";

describe("Authgear SQL claim validation", () => {
  it("rejects missing or mismatched issuer, client ID, and role during account linking", () => {
    expect(linkFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'iss'\s+IS DISTINCT FROM\s+'https:\/\/hazard-vaa5a1\.authgear\.cloud'/i);
    expect(linkFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'client_id'\s+IS DISTINCT FROM\s+'dc6d6ab3e7130ca5'/i);
    expect(linkFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'role'\s+IS DISTINCT FROM\s+'authenticated'/i);
  });

  it("rejects missing or mismatched issuer, client ID, and role during atomic roadmap creation", () => {
    expect(saveFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'iss'\s+IS DISTINCT FROM\s+'https:\/\/hazard-vaa5a1\.authgear\.cloud'/i);
    expect(saveFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'client_id'\s+IS DISTINCT FROM\s+'dc6d6ab3e7130ca5'/i);
    expect(saveFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'role'\s+IS DISTINCT FROM\s+'authenticated'/i);
  });

  it("fails closed for missing subject and verified-email claims", () => {
    expect(linkFunction).toMatch(/authgear_subject\s+is\s+null\s+or\s+auth\.uid\(\)\s+is\s+distinct\s+from\s+authgear_subject/i);
    expect(linkFunction).toMatch(/coalesce\([\s\S]*?is_verified[\s\S]*?\s*,\s*'false'\)\s*<>\s*'true'/i);
    expect(linkFunction).toMatch(/verified_email\s+is\s+null/i);
    expect(saveFunction).toMatch(/authgear_subject\s+is\s+null\s+or\s+auth\.uid\(\)\s+is\s+distinct\s+from\s+authgear_subject/i);
    expect(saveFunction).toMatch(/coalesce\([\s\S]*?is_verified[\s\S]*?\s*,\s*'false'\)\s*<>\s*'true'/i);
  });
});


const profileGuardFunction =
  primaryAuthMigration.match(/create or replace function public\\.guard_profile_admin_flag\\(\\)[\\s\\S]*?\\$guard\\$;/i)?.[0] ?? "";

describe("Authgear profile administrator guard hardening", () => {
  it("keeps the profile guard SECURITY INVOKER with a catalog-only search_path", () => {
    expect(profileGuardFunction).toMatch(/SECURITY\\s+INVOKER/i);
    expect(profileGuardFunction).toMatch(
      /SET\\s+search_path\\s*=\\s*pg_catalog\\s*,\\s*pg_temp/i
    );
    expect(profileGuardFunction).not.toMatch(/SET\\s+search_path\\s*=\\s*public/i);
  });

  it("returns SQLSTATE 42501 when an untrusted role changes is_admin", () => {
    expect(profileGuardFunction).toMatch(
      /RAISE\\s+EXCEPTION\\s+USING\\s+ERRCODE\\s*=\\s*'42501'/i
    );
  });
});
