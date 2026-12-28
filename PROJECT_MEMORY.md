# PROJECT_MEMORY.md — Skilldrem

**Last verified:** 2026-12-28  
**Repository:** https://github.com/mindsclub20/skilldrem  
**Production:** https://skilldrem.vercel.app  
**Primary branch:** `main`

## Product objective

Skilldrem is an AI learning-roadmap curator for Indian and global learners. It helps learners discover paths, free-first resources, guided learning sprints, AI assistance, and milestone-based progress.

## Application stack

- Next.js 15.5.28, TypeScript, Tailwind CSS 4
- Supabase JS and PostgreSQL
- Groq primary / Gemini fallback in the application provider code
- Optional Firecrawl research integration
- Vercel hosting and GitHub Actions quality workflow

Provider code being present does not mean live AI credentials or end-to-end provider calls were tested in this run.

## Current verified infrastructure — 2026-12-28

### GitHub

- Repository: `mindsclub20/skilldrem`
- Default branch: `main`
- Main head: `8a01416ee6376c56e3d61b308235bba05e7457a7`
- Snapshot: 46 branches, 35 open pull requests, 1 open issue (Issue #3).
- The active engineering log is maintained in [Issue #3](https://github.com/mindsclub20/skilldrem/issues/3).

### Vercel

- Project: `skilldrem`
- Production domain: https://skilldrem.vercel.app
- Production alias currently resolves to READY deployment `dpl_3i9p8mkBmoRj4L3oDTeeFkFNzCuM`.
- Production commit: `1e64467a6812937f87c2215e102452680a17d3ab`.
- Production is behind the current main head; no production deployment was initiated on 2026-12-28.
- Aggregated Vercel runtime-error query returned no errors for the selected 24-hour window.
- Vercel Security Review findings endpoint returned HTTP 404; no Security Review assessment is claimed.

### Supabase

- Active project: `ugabwprhvvwapjdzkieq` (Skilldrem, `eu-west-1`).
- Status: `ACTIVE_HEALTHY`; PostgreSQL 17.11.
- Eight public tables; RLS enabled on all eight; 19 policies.
- Four migrations are recorded as applied:
  - `20261110131631` — `initial_skilldrem_schema`
  - `20261110131641` — `user_milestone_progress`
  - `20261110131720` — `restrict_auth_trigger_function`
  - `20261110131747` — `rls_policy_performance_tuning`
- The `user_milestone_progress` database migration is applied. The client-side Workspace integration is still pending; see PR #4 and [PROGRESS_PERSISTENCE.md](PROGRESS_PERSISTENCE.md).
- Production read-only inspection found that `public.profiles` has only the `profiles_set_updated_at` trigger; the proposed `guard_profile_admin_flag` trigger is not installed.
- `anon` and `authenticated` currently have effective `TRIGGER` privilege on all 8 public relations. PR #41 proposes the narrowly scoped revocation migration. Supabase documents that TRIGGER requires a SQL session and that API roles cannot connect directly, so this is least-privilege hardening rather than a standalone Data API exploit.
- Security Advisor: Leaked Password Protection Disabled (warning); nine unused indexes (informational); no health findings.

## Current security and release blockers

1. **P0 — Profile administrator protection:** the production profile guard is absent. PR #39 proposes the standalone guard; it remains draft and unmerged.
2. **P1 — Client trigger privilege (least-privilege hardening):** both API roles retain effective TRIGGER privilege on 8/8 public relations. PR #41 proposes the existing-object and postgres-default revocation; it is stacked on PR #39.
3. **Authgear:** PR #11 and dependent PRs remain unmerged. Authgear Portal/JWT and Supabase Custom OIDC configuration have not been verified as a live production replacement.
4. **CI:** main's workflow currently runs PR checks only for PRs targeting `main`, push checks on `main` and `feature/**`, and has no separate ESLint step. PR #38 proposes the mainline correction; it remains unmerged.
5. **Authenticated QA:** Vercel preview SSO protection prevents unauthenticated visual checks of protected learner flows. Do not bypass it.
6. **Password security:** Leaked Password Protection remains disabled; owner-side configuration and verification are pending.

The Supabase audit was read-only. No production migrations, grants, policies, rows, secrets, or environment variables were changed.

## Active engineering branches and pull requests

- PR #38 — mainline CI and lint workflow correction (draft).
- PR #39 — standalone profile administrator guard (draft; base `main`).
- PR #40 — preserve the guard in the Authgear migration (draft; stacked on PR #11).
- PR #41 — revoke client TRIGGER privileges (draft; stacked on PR #39).
- PR #42 — current project documentation reconciliation (draft).
- PR #11 — Authgear primary-auth migration (draft).
- PR #17 — retryable Authgear onboarding persistence (draft).
- PR #4 — saved roadmap progress client integration (open).

Do not create duplicate work for an existing open PR without first reviewing its current head and dependency chain.

## Operating constraints

- Skilldrem only.
- Never merge a PR without explicit approval.
- Never deploy to production without explicit approval.
- Never apply production migrations or change grants/RLS without explicit approval.
- Never modify production secrets or environment variables.
- Do not create a paid Supabase staging branch or purchase services.
- Prefer read-only production checks; use a safe non-production database only if one is already available and authorized.
- Do not claim authenticated E2E or responsive visual QA unless it was actually completed.

## Historical project-reference note

The current local template `.env.local.example` points to `https://ugabwprhvvwapjdzkieq.supabase.co`. Older November handoff documents are retained as historical snapshots and must not be used as current infrastructure instructions.
