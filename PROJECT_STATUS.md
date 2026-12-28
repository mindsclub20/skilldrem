# PROJECT_STATUS.md — Skilldrem

**Date:** 2026-12-28  
**Overall state:** Production is operational, but the current main branch is ahead of production and the production database has unresolved least-privilege findings. No release is approved.

## Verified deployment state

- Repository: https://github.com/mindsclub20/skilldrem
- Main head: `8a01416ee6376c56e3d61b308235bba05e7457a7`
- Production: https://skilldrem.vercel.app
- Production alias resolves to READY deployment `dpl_3i9p8mkBmoRj4L3oDTeeFkFNzCuM`.
- Production commit: `1e64467a6812937f87c2215e102452680a17d3ab`.
- Production remains behind main. No production deployment was initiated today.
- Vercel aggregated runtime errors: no errors found in the selected 24-hour window.

## Supabase production state

- Active project: `ugabwprhvvwapjdzkieq`, region `eu-west-1`.
- PostgreSQL 17.11, `ACTIVE_HEALTHY`.
- Eight public tables; RLS enabled on 8/8; 19 policies.
- Four migrations are applied, including `user_milestone_progress` (`20261110131641`).
- The progress database migration is applied; WorkspaceClient persistence integration is still pending PR #4.
- Current `public.profiles` trigger list contains only `profiles_set_updated_at`; `guard_profile_admin_flag` is absent.
- Effective client TRIGGER privilege remains on 8/8 public relations for both `anon` and `authenticated`.
- Security Advisor: Leaked Password Protection Disabled (warning), nine unused indexes (informational), no health findings.

## Priority security work

| Priority | Item | Evidence / status |
|---|---|---|
| P0 | Profile administrator guard | Missing in production; proposed in draft PR #39 |
| P1 | Revoke client TRIGGER privilege (least-privilege hardening) | Effective on 8/8 relations; proposed in draft PR #41, stacked on #39 |
| P1 | Preserve guard through Authgear migration | Draft PR #40, stacked on PR #11 |
| P1 | Authgear Portal and Supabase Custom OIDC | Live configuration not verified |
| P1 | Two-account data isolation | Not yet completed |
| P1 | Mainline CI correction | Draft PR #38; not active on main |
| P2 | Leaked Password Protection | Disabled; owner-side action and recheck pending |
| P2 | Authenticated desktop/mobile QA | Pending authorized preview session |

Supabase guidance states that TRIGGER requires a SQL session and that anon/authenticated cannot connect directly. Treat PR #41 as least-privilege hardening, not as the standalone Data API escalation path.

## CI and repository state

- Snapshot: 44 branches, 33 open PRs, one open issue.
- Main's current `.github/workflows/ci.yml` targets PRs to `main` only and push events on `main` and `feature/**`; there is no separate ESLint step.
- PR #38 proposes broader stacked-branch triggers and a dedicated lint step. It remains draft/unmerged.
- PR #41 has a successful exact-head push workflow, but no PR-event workflow run was returned for its current head/base combination.
- Main branch protection could not be independently verified through the connected GitHub permission scope.

## Learner experience work

- PR #4: saved roadmap progress client integration; open.
- PR #17: retryable Authgear onboarding persistence; open.
- PR #5: older onboarding reliability/accessibility work; open and requires reconciliation with the Authgear-specific branch before any merge.
- Dashboard next-action and query-error states remain incomplete.
- The mobile header/navigation issue is recorded in Issue #3.

## Release gates

Do not release until the P0 profile guard and least-privilege changes have independent SQL review, safe non-production execution/verification, successful CI, and an inspected preview. Authgear/OIDC and two-account isolation must be verified before treating the authentication migration as production-ready.

No production migration, SQL write, grant, RLS policy, secret, environment variable, or production deployment was changed in this run.
