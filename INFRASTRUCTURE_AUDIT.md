> **Historical snapshot — 2026-11-08.** This audit reflects the connector access and project state at that time. The active Supabase project is now `ugabwprhvvwapjdzkieq` in `eu-west-1`; the old project reference below is historical only. Current verified infrastructure is in [PROJECT_STATUS.md](PROJECT_STATUS.md) and [PROJECT_MEMORY.md](PROJECT_MEMORY.md).

# INFRASTRUCTURE_AUDIT.md — Skilldrem

**Historical date:** 2026-11-08 (Master Execution 2)

## Vercel
- Production URL https://skilldrem.vercel.app — live
- Env names: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_ANON_KEY), GROQ_API_KEY, GEMINI_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY, FIRECRAWL_API_KEY
- No production env mutation in that historical run

## Supabase
- Historical project: lxlbuljcecratjypmoxi (eu-west-1)
- Connector: list_tables / SQL / advisors permission denied in that historical run
- Schema inferred from code at the time: profiles, user_preferences, journeys, milestones, user_journeys, ai_sessions, resources
- user_milestone_progress migration was authored but not yet applied at that time

## AI
- Groq primary (openai/gpt-oss-20b), Gemini fallback (gemini-3.8-flash)
- Firecrawl optional with HTTPS/public URL safety
- Live key tests blocked in that historical run

## Middleware
- Protects /dashboard, /onboarding, /admin, /assistant, /workspace, /georny
- Live: /workspace redirects unauthenticated users to login — verified in that historical run
