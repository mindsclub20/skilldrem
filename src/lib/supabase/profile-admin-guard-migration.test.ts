import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationUrl = new URL(
  "../../../supabase/migrations/20261125120000_profile_admin_guard.sql",
  import.meta.url
);
const verificationUrl = new URL(
  "../../../supabase/tests/profile_admin_guard.sql",
  import.meta.url
);

const migration = existsSync(migrationUrl)
  ? readFileSync(migrationUrl, "utf8")
  : "";
const verification = existsSync(verificationUrl)
  ? readFileSync(verificationUrl, "utf8")
  : "";

describe("standalone profile administrator guard migration", () => {
  it("uses SECURITY INVOKER and a catalog-only search path", () => {
    expect(migration).toMatch(/create or replace function public\\.guard_profile_admin_flag\\(\\)/i);
    expect(migration).toMatch(
      /returns trigger[\\s\\S]*?language plpgsql[\\s\\S]*?security invoker[\\s\\S]*?set search_path\\s*=\\s*pg_catalog\\s*,\\s*pg_temp/i
    );
    expect(migration).not.toMatch(/security definer/i);
  });

  it("rejects admin elevation on both INSERT and UPDATE for untrusted roles", () => {
    expect(migration).toMatch(
      /if current_user in \\('postgres', 'service_role', 'supabase_admin'\\) then/i
    );
    expect(migration).toMatch(
      /if tg_op = 'INSERT' then[\\s\\S]*?coalesce\\(new\\.is_admin, false\\)[\\s\\S]*?raise exception using errcode = '42501'/i
    );
    expect(migration).toMatch(
      /if new\\.is_admin is distinct from old\\.is_admin then[\\s\\S]*?raise exception using errcode = '42501'/i
    );
  });

  it("attaches an unconditional row-level BEFORE INSERT OR UPDATE trigger", () => {
    expect(migration).toMatch(
      /create trigger guard_profile_admin_flag[\\s\\S]*?before insert or update on public\\.profiles[\\s\\S]*?for each row[\\s\\S]*?execute function public\\.guard_profile_admin_flag\\(\\)/i
    );
    expect(migration).not.toMatch(/when\\s*\\(/i);
    expect(migration).not.toMatch(/before insert or update of/i);
  });

  it("provides a read-only catalog verifier for the function and trigger", () => {
    expect(verification).toContain("FROM pg_proc p");
    expect(verification).toContain("NOT p.prosecdef");
    expect(verification).toContain("search_path=pg_catalog, pg_temp");
    expect(verification).toContain("FROM pg_trigger t");
    expect(verification).toContain("t.tgqual IS NULL");
    expect(verification).toContain("cardinality(t.tgattr) = 0");
    expect(verification).toContain("RAISE EXCEPTION");
  });
});
