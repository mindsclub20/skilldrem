# PROGRESS_PERSISTENCE.md — Skilldrem

**Last verified:** 2026-12-28  
**Active Supabase project:** `ugabwprhvvwapjdzkieq` (`eu-west-1`)  
**Database migration status:** `user_milestone_progress` is applied in production.  
**Client integration status:** Pending; PR #4 remains open.

## Problem

The Workspace milestone completion map is currently held in React state on main. The current `src/app/workspace/WorkspaceClient.tsx` does not call the roadmap-progress API, so progress in that UI is not yet restored from or persisted to the server.

## Existing structures

| Table | Role |
|---|---|
| `journeys` | Saved roadmaps |
| `milestones` | Ordered milestones for a journey |
| `user_journeys` | User enrollment and progress summary |
| `user_preferences` | Personalization inputs |
| `user_milestone_progress` | Per-user milestone completion records |

## Production migration evidence

The connected Supabase migration history for project `ugabwprhvvwapjdzkieq` lists:

- Version `20261110131641` — `user_milestone_progress`

The project currently reports `ACTIVE_HEALTHY` on PostgreSQL 17.11. The migration is already applied; do not reapply it or describe it as pending.

## API surface in the repository

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/ai/roadmap/progress?journey_id=` | Load current-user completions and progress |
| POST | `/api/ai/roadmap/progress` | Persist milestone completion and recompute progress |
| GET | `/api/ai/roadmap/list` | List the current user's saved journeys |

The route implementation derives identity from the authenticated server-side session; it must not trust a client-supplied user ID.

## Remaining client work

PR #4 (`feat: persist and restore saved roadmap progress`) proposes the Workspace integration:

- Restore an owned/enrolled saved roadmap.
- Load progress by server milestone IDs.
- Persist completion toggles.
- Reconcile optimistic UI with server responses.
- Show loading, sync, error, retry, and migration-unavailable states.

PR #4 is open. Do not claim the end-to-end learner progress loop is complete until the client integration is merged, deployed through the approved release process, and tested with an authorized account.

## Verification and safety

- The production migration history was inspected read-only.
- No production SQL writes or migration changes were made in this run.
- Keep per-user access protected by RLS and verify allow/deny behavior for both `anon` and `authenticated` before any future schema change.
