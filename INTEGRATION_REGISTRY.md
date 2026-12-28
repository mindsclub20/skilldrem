> **Historical snapshot — 2026-11-08.** This registry describes connector access during the original handoff and is not current connector status. The active Supabase project is `ugabwprhvvwapjdzkieq`. Current infrastructure and release status are maintained in [PROJECT_STATUS.md](PROJECT_STATUS.md) and [PROJECT_MEMORY.md](PROJECT_MEMORY.md).

# INTEGRATION_REGISTRY.md — Skilldrem

**Historical update:** 2026-11-08 (Master Execution 2)

| Connector | State in the historical run | Historical verification |
|-----------|-----------------------------|-------------------------|
| GitHub | Connected and used | Source, commits, and workflow access |
| Vercel | Documented only in that run | Production URL was reachable |
| Supabase | Schema/SQL/advisor access unavailable in that run | Connector permission denied |
| Groq | Provider code present; live call not verified | Source and environment variable name only |
| Gemini | Provider code present; live call not verified | Source and environment variable name only |
| Firecrawl | Optional provider code present | Client and URL-safety code inspection |

## Environment variable names

- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_ANON_KEY)
- GROQ_API_KEY
- GEMINI_API_KEY (alias GOOGLE_GENERATIVE_AI_API_KEY)
- FIRECRAWL_API_KEY

Do not store secret values in this registry.
