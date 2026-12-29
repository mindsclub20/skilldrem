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
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.guard_profile_admin_flag()");
    expect(migration).toContain("SECURITY INVOKER");
    expect(migration).toContain("SET search_path = pg_catalog, pg_temp");
    expect(migration).not.toMatch(/SECURITY DEFINER/i);
  });

  it("rejects admin elevation on both INSERT and UPDATE for untrusted roles", () => {
    expect(migration).toContain(
      "IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN"
    );
    expect(migration).toContain("IF TG_OP = 'INSERT' THEN");
    expect(migration).toContain("COALESCE(NEW.is_admin, false)");
    expect(migration).toContain("IF NEW.is_admin IS DISTINCT FROM OLD.is_admin THEN");
    expect(migration).toContain("ERRCODE = '42501'");
  });

  it("attaches an unconditional row-level BEFORE INSERT OR UPDATE trigger", () => {
    expect(migration).toContain("BEFORE INSERT OR UPDATE ON public.profiles");
    expect(migration).toContain("FOR EACH ROW");
    expect(migration).toContain("EXECUTE FUNCTION public.guard_profile_admin_flag()");
    expect(migration.toUpperCase()).not.toContain("WHEN (");
    expect(migration.toUpperCase()).not.toContain("BEFORE INSERT OR UPDATE OF");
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
