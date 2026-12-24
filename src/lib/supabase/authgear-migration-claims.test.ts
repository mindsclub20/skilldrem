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
const progressMigration = readFileSync(
  new URL("../../../supabase/migrations/20261210120000_authgear_atomic_roadmap_progress.sql", import.meta.url),
  "utf8"
);
const accessVerification = readFileSync(
  new URL("../../../supabase/tests/anon_public_access.sql", import.meta.url),
  "utf8"
);

const linkFunction =
  primaryAuthMigration.match(/create function public\.link_authgear_identity\(\)[\s\S]*?\$\$;/i)?.[0] ?? "";
const saveFunction =
  atomicSaveMigration.match(/create or replace function public\.create_authgear_journey\([\s\S]*?\$\$;/i)?.[0] ?? "";
const progressFunction =
  progressMigration.match(/create function public\.set_authgear_roadmap_progress\([\s\S]*?\$function\$;/i)?.[0] ?? "";
const profileAdminGuardFunction =
  primaryAuthMigration.match(
    /create or replace function public\.guard_profile_admin_flag\(\)[\s\S]*?\$guard\$;/i
  )?.[0] ?? "";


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

  it("rejects missing or mismatched issuer, client ID, and role during atomic progress updates", () => {
    expect(progressFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'iss'\s+is distinct from\s+'https:\/\/hazard-vaa5a1\.authgear\.cloud'/i);
    expect(progressFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'client_id'\s+is distinct from\s+'dc6d6ab3e7130ca5'/i);
    expect(progressFunction).toMatch(/auth\.jwt\(\)\s*->>\s*'role'\s+is distinct from\s+'authenticated'/i);
  });

  it("binds atomic progress updates to a verified UUID subject and preserves caller RLS", () => {
    expect(progressFunction).toMatch(/coalesce\(auth\.jwt\(\)\s*->>\s*'https:\/\/authgear\.com\/claims\/user\/is_verified',\s*'false'\)\s*<>\s*'true'/i);
    expect(progressFunction).toMatch(/v_user_id\s*:=\s*nullif\(auth\.jwt\(\)\s*->>\s*'sub',\s*''\)::uuid/i);
    expect(progressFunction).toMatch(/when invalid_text_representation[\s\S]*?raise exception 'Invalid Authgear subject'/i);
    expect(progressFunction).toMatch(/v_user_id is null or auth\.uid\(\) is distinct from v_user_id/i);
    expect(progressFunction).toMatch(/security invoker/i);
    expect(progressFunction).toMatch(/set search_path = pg_catalog, auth, pg_temp/i);
    expect(progressMigration).toMatch(
      /revoke all on function public\.set_authgear_roadmap_progress\(uuid,\s*jsonb\) from public, anon;/i
    );
    expect(progressMigration).toMatch(
      /grant execute on function public\.set_authgear_roadmap_progress\(uuid,\s*jsonb\) to authenticated;/i
    );
  });

  it("fails closed for missing subject and verified-email claims", () => {
    expect(linkFunction).toMatch(/authgear_subject\s+is\s+null\s+or\s+auth\.uid\(\)\s+is\s+distinct\s+from\s+authgear_subject/i);
    expect(linkFunction).toMatch(/coalesce\([\s\S]*?is_verified[\s\S]*?\s*,\s*'false'\)\s*<>\s*'true'/i);
    expect(linkFunction).toMatch(/verified_email\s+is\s+null/i);
    expect(saveFunction).toMatch(/authgear_subject\s+is\s+null\s+or\s+auth\.uid\(\)\s+is\s+distinct\s+from\s+authgear_subject/i);
    expect(saveFunction).toMatch(/coalesce\([\s\S]*?is_verified[\s\S]*?\s*,\s*'false'\)\s*<>\s*'true'/i);
  });

  it("revokes explicit authenticated defaults on future public functions and sequences", () => {
    for (const role of ["postgres", "supabase_admin"]) {
      const functionDefaultPattern =
        "ALTER DEFAULT PRIVILEGES FOR ROLE " + role +
        " IN SCHEMA public\\s+REVOKE EXECUTE ON FUNCTIONS FROM authenticated;";
      const sequenceDefaultPattern =
        "ALTER DEFAULT PRIVILEGES FOR ROLE " + role +
        " IN SCHEMA public\\s+REVOKE ALL ON SEQUENCES FROM authenticated;";

      expect(primaryAuthMigration).toMatch(new RegExp(functionDefaultPattern, "i"));
      expect(primaryAuthMigration).toMatch(new RegExp(sequenceDefaultPattern, "i"));
    }

    expect(primaryAuthMigration).toMatch(
      /REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;/i
    );
    expect(primaryAuthMigration).toMatch(
      /REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM authenticated;/i
    );
  });

  it("checks every public routine and allows only exact approved RPC signatures", () => {
    const routineKindChecks =
      accessVerification.match(/p\.prokind\s+IN\s*\(\s*'f'\s*,\s*'p'\s*,\s*'a'\s*,\s*'w'\s*\)/gi) ?? [];

    expect(routineKindChecks).toHaveLength(3);
    expect(accessVerification).toMatch(
      /p\.oid\s+NOT\s+IN\s*\([\s\S]*?'public\.link_authgear_identity\(\)'::regprocedure[\s\S]*?'public\.create_authgear_journey\(jsonb,\s*jsonb\)'::regprocedure[\s\S]*?'public\.set_authgear_roadmap_progress\(uuid,\s*jsonb\)'::regprocedure[\s\S]*?\)/i
    );
    expect(accessVerification).not.toMatch(/p\.proname\s+NOT\s+IN/i);
  });

  it("requires authenticated execution for every approved Authgear RPC", () => {
    const requiredRpcGrants = [
      /has_function_privilege\s*\(\s*'authenticated'\s*,\s*'public\.link_authgear_identity\(\)'::regprocedure\s*,\s*'EXECUTE'\s*\)/i,
      /has_function_privilege\s*\(\s*'authenticated'\s*,\s*'public\.create_authgear_journey\(jsonb,\s*jsonb\)'::regprocedure\s*,\s*'EXECUTE'\s*\)/i,
      /has_function_privilege\s*\(\s*'authenticated'\s*,\s*'public\.set_authgear_roadmap_progress\(uuid,\s*jsonb\)'::regprocedure\s*,\s*'EXECUTE'\s*\)/i,
    ];

    for (const grantCheck of requiredRpcGrants) {
      expect(accessVerification).toMatch(grantCheck);
    }
  });

  it("checks that PUBLIC cannot execute any public routine", () => {
    expect(accessVerification).toMatch(
      /aclexplode\s*\(\s*coalesce\s*\(\s*p\.proacl\s*,\s*acldefault\s*\(\s*'f'\s*,\s*p\.proowner\s*\)\s*\)\s*\)/i
    );
    expect(accessVerification).toMatch(
      /acl\.grantee\s*=\s*0[\s\S]*?acl\.privilege_type\s*=\s*'EXECUTE'/i
    );
  });

  it("requires row-level security on every public table", () => {
    expect(accessVerification).toMatch(
      /FROM pg_class c\s+JOIN pg_namespace n ON n\.oid = c\.relnamespace[\s\S]*?n\.nspname = 'public'[\s\S]*?c\.relkind IN \('r', 'p'\)[\s\S]*?NOT c\.relrowsecurity[\s\S]*?RAISE EXCEPTION 'RLS is disabled on one or more public tables'/i
    );
  });

  it("verifies every authenticated data table has its restrictive Authgear identity policy", () => {
    const expectedPolicies = [
      "('profiles', 'authgear_only_profiles')",
      "('user_preferences', 'authgear_only_user_preferences')",
      "('user_journeys', 'authgear_only_user_journeys')",
      "('ai_sessions', 'authgear_only_ai_sessions')",
      "('user_milestone_progress', 'authgear_only_user_milestone_progress')",
      "('journeys', 'authgear_only_journeys')",
      "('milestones', 'authgear_only_milestones')",
      "('resources', 'authgear_only_resources')",
    ];

    for (const expectedPolicy of expectedPolicies) {
      expect(accessVerification).toContain(expectedPolicy);
    }

    expect(accessVerification).toMatch(
      /FROM pg_policies[\s\S]*?tablename\s*=\s*policy_record\.table_name[\s\S]*?policyname\s*=\s*policy_record\.policy_name/i
    );
    expect(accessVerification).toMatch(/permissive\s*=\s*'RESTRICTIVE'/i);
    expect(accessVerification).toMatch(/roles\s*=\s*ARRAY\['authenticated'\]::name\[\]/i);
    expect(accessVerification).toMatch(/cmd\s*=\s*'ALL'/i);
    expect(accessVerification).toContain("'https://hazard-vaa5a1.authgear.cloud'");
    expect(accessVerification).toContain("'dc6d6ab3e7130ca5'");
    expect(accessVerification).toContain("'https://authgear.com/claims/user/is_verified'");
    expect((accessVerification.match(/IN COALESCE\(qual, ''\)/gi) ?? [])).toHaveLength(3);
    expect((accessVerification.match(/IN COALESCE\(with_check, ''\)/gi) ?? [])).toHaveLength(3);
  });

  it("checks default privileges for every public-schema object owner", () => {
    const defaultAclChecks =
      accessVerification.match(
        /IF EXISTS\s*\(\s*SELECT 1\s+FROM pg_default_acl d[\s\S]*?\)\s*THEN/gi
      ) ?? [];

    expect(defaultAclChecks).toHaveLength(4);

    for (const defaultAclCheck of defaultAclChecks) {
      expect(defaultAclCheck).toMatch(/d\.defaclnamespace\s+IN\s*\(0::oid,\s*'public'::regnamespace\)/i);
      expect(defaultAclCheck).not.toMatch(/d\.defaclrole\s+IN\s*\(/i);
    }
  });
  it("pins the SECURITY DEFINER identity linker to trusted schemas only", () => {
    const linkFunctionHeader = linkFunction.split(/\bas\s+\$\$/i)[0] ?? "";

    expect(linkFunctionHeader).toMatch(/security definer/i);
    expect(linkFunctionHeader).toMatch(
      /set search_path\s*=\s*pg_catalog\s*,\s*pg_temp/i
    );
    expect(linkFunctionHeader).not.toMatch(
      /set search_path\s*=[^;]*\b(public|auth)\b/i
    );
    expect(accessVerification).toMatch(
      /p\.oid\s*=\s*'public\.link_authgear_identity\(\)'::regprocedure[\s\S]*?p\.prosecdef[\s\S]*?setting\s*=\s*'search_path=pg_catalog, pg_temp'[\s\S]*?RAISE EXCEPTION 'Authgear identity-link SECURITY DEFINER function has an unsafe search_path'/i
    );
    expect(accessVerification).toContain(
      "Authgear identity-link SECURITY DEFINER function has an unsafe search_path"
    );
  });

  it("requires the SECURITY DEFINER identity linker to have a non-client owner", () => {
    const ownerGuardStart = accessVerification.indexOf(
      "-- A SECURITY DEFINER identity linker must not be owned by an API role."
    );
    const ownerGuardEnd = accessVerification.indexOf("  IF EXISTS (", ownerGuardStart);
    const ownerGuard = accessVerification.slice(ownerGuardStart, ownerGuardEnd);

    expect(ownerGuardStart).toBeGreaterThanOrEqual(0);
    expect(ownerGuard).toContain(
      "p.oid = 'public.link_authgear_identity()'::regprocedure"
    );
    expect(ownerGuard).toContain("p.prosecdef");
    expect(ownerGuard).toContain("owner_role.oid = p.proowner");
    expect(ownerGuard).toContain(
      "owner_role.rolname IN ('anon', 'authenticated', 'service_role')"
    );
    expect(ownerGuard).toContain(
      "Authgear identity-link SECURITY DEFINER function has an unsafe owner"
    );
  });;


  it("rejects client-owned SECURITY DEFINER routines across the public schema", () => {
    const publicDefinerOwnerGuardStart = accessVerification.indexOf(
      "-- No public SECURITY DEFINER routine may be owned by an API role."
    );
    const publicDefinerOwnerGuardEnd = accessVerification.indexOf(
      "RAISE EXCEPTION 'Public SECURITY DEFINER routine has an unsafe owner';",
      publicDefinerOwnerGuardStart
    );
    const publicDefinerOwnerGuard = accessVerification.slice(
      publicDefinerOwnerGuardStart,
      publicDefinerOwnerGuardEnd
    );

    expect(publicDefinerOwnerGuardStart).toBeGreaterThanOrEqual(0);
    expect(publicDefinerOwnerGuard).toContain(
      "JOIN pg_namespace n ON n.oid = p.pronamespace"
    );
    expect(publicDefinerOwnerGuard).toContain(
      "JOIN pg_roles owner_role ON owner_role.oid = p.proowner"
    );
    expect(publicDefinerOwnerGuard).toContain("n.nspname = 'public'");
    expect(publicDefinerOwnerGuard).toContain("p.prokind IN ('f', 'p')");
    expect(publicDefinerOwnerGuard).toContain("p.prosecdef");
    expect(publicDefinerOwnerGuard).toContain(
      "owner_role.rolname IN ('anon', 'authenticated', 'service_role')"
    );
    expect(publicDefinerOwnerGuardEnd).toBeGreaterThan(publicDefinerOwnerGuardStart);
  });

  it("checks global and public-schema default ACLs for application roles", () => {
    const defaultAclGuardStart = accessVerification.indexOf(
      "-- Inspect every object owner: a new owner must not reintroduce unsafe defaults."
    );
    const defaultAclGuardEnd = accessVerification.indexOf(
      "FOR column_record IN",
      defaultAclGuardStart
    );
    const defaultAclGuard = accessVerification.slice(
      defaultAclGuardStart,
      defaultAclGuardEnd
    );

    expect(defaultAclGuardStart).toBeGreaterThanOrEqual(0);
    expect(defaultAclGuardEnd).toBeGreaterThan(defaultAclGuardStart);
    expect(
      defaultAclGuard.split("d.defaclnamespace IN (0::oid, 'public'::regnamespace)").length - 1
    ).toBe(4);
  });

  it("keeps the profile-admin trigger function on a trusted search_path", () => {
    expect(profileAdminGuardFunction).toMatch(
      /set search_path\s*=\s*pg_catalog\s*,\s*pg_temp/i
    );
    expect(profileAdminGuardFunction).not.toMatch(/set search_path\s*=\s*public/i);
    expect(profileAdminGuardFunction).not.toMatch(/\bsecurity\s+definer\b/i);
  });

  it("verifies the stored profile-admin trigger function security mode and search_path", () => {
    const profileAdminGuardStart = accessVerification.indexOf(
      "-- Verify the profile-admin trigger function uses a trusted search_path."
    );
    const profileAdminGuardEnd = accessVerification.indexOf("END IF;", profileAdminGuardStart);
    const profileAdminGuard = accessVerification.slice(
      profileAdminGuardStart,
      profileAdminGuardEnd
    );

    expect(profileAdminGuardStart).toBeGreaterThanOrEqual(0);
    expect(profileAdminGuard).toContain(
      "'public.guard_profile_admin_flag()'::regprocedure"
    );
    expect(profileAdminGuard).toContain("AND NOT p.prosecdef");
    expect(profileAdminGuard).toContain("search_path=pg_catalog, pg_temp");
    expect(profileAdminGuardEnd).toBeGreaterThan(profileAdminGuardStart);
  });


  it("verifies the profile-admin guard trigger is installed and enabled on public.profiles", () => {
    const profileAdminTriggerStart = accessVerification.indexOf(
      "-- Verify the profile-admin guard is installed and enabled on public.profiles."
    );
    const profileAdminTriggerEnd = accessVerification.indexOf("END IF;", profileAdminTriggerStart);
    const profileAdminTrigger = accessVerification.slice(
      profileAdminTriggerStart,
      profileAdminTriggerEnd
    );

    expect(profileAdminTriggerStart).toBeGreaterThanOrEqual(0);
    expect(profileAdminTrigger).toContain("FROM pg_trigger t");
    expect(profileAdminTrigger).toContain("t.tgname = 'guard_profile_admin_flag'");
    expect(profileAdminTrigger).toContain("t.tgrelid = 'public.profiles'::regclass");
    expect(profileAdminTrigger).toContain(
      "t.tgfoid = 'public.guard_profile_admin_flag()'::regprocedure"
    );
    expect(profileAdminTrigger).toContain("NOT t.tgisinternal");
    expect(profileAdminTrigger).toContain("t.tgenabled IN ('O', 'A')");
    expect(profileAdminTrigger).toContain("AND t.tgqual IS NULL");
    expect(profileAdminTrigger).toContain("AND cardinality(t.tgattr) = 0");
    expect(profileAdminTrigger).toContain("(t.tgtype & 1) = 1");
    expect(profileAdminTrigger).toContain("(t.tgtype & 2) = 2");
    expect(profileAdminTrigger).toContain("(t.tgtype & 4) = 4");
    expect(profileAdminTrigger).toContain("(t.tgtype & 16) = 16");
    expect(profileAdminTriggerEnd).toBeGreaterThan(profileAdminTriggerStart);
  });

});
