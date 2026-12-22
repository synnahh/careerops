# Technical debt

Known weaknesses, why they exist, and what fixing them takes. Highest impact first.

| # | Item | Why it's here | Fix |
|---|---|---|---|
| 1 | **No login** | Single-user ADR. Safe only on this computer (see `docs/security/local-api.md`). | Phase 6: session auth before any hosting. |
| 2 | **Never run against Supabase itself** | CI is set up to run the production driver on a real Postgres 17 server, but Supabase's connection pooler is its own thing. | Run `npm run db:migrate` and a smoke test once Supabase is set up. |
| 3 | **Whole-table reads** | `/opportunities`, analytics and the dashboard load every row and filter in JS. Fine for thousands of postings; slow at hundreds of thousands. | Push filters and ranking into SQL when it matters. |
| 4 | **Drafting with a real Ollama model is untested end to end** | Unit tests use a fake model. | Run with `OLLAMA_MODEL` set and review the drafts. |
| 5 | **Browser tests cover the main flows only** | 5 tests: page loads, dismiss and restore, pipeline, outreach approval, backup and restore. Search editing, drag and drop, themes and phone layouts are still checked by hand. | Add a test whenever one of these changes. |
| 6 | **`esbuild` override in the API** | `drizzle-kit` still depends on the abandoned `@esbuild-kit`, which asks for an `esbuild` with a known advisory. `package.json` overrides it to 0.25. | Remove the override once `drizzle-kit` drops `@esbuild-kit`. |
