# Technical debt

Known weaknesses, why they exist, and what fixing them takes. Highest impact first.

| # | Item | Why it's here | Fix |
|---|---|---|---|
| 1 | **No login** | Single-user ADR. Safe only on this computer (see `docs/security/local-api.md`). | Phase 6: session auth before any hosting. |
| 2 | **Supabase path untested since the drizzle 0.45 upgrade** | Tests run on PGlite with the real migrations. The `postgres-js` driver path (`npm run dev` with `DATABASE_URL`) hasn't been run against Supabase. | Run `npm run db:migrate` and a smoke test once Supabase is set up. |
| 3 | **Outreach daily limit can be exceeded by simultaneous requests** | The check and the insert run in one transaction at READ COMMITTED, so two "mark sent" requests at the same moment could both pass. One user clicking makes this near impossible. | Lock with `pg_advisory_xact_lock` or SERIALIZABLE in `actOnMessage`. |
| 4 | **Whole-table reads** | `/opportunities`, analytics and the dashboard load every row and filter in JS. Fine for thousands of postings; slow at hundreds of thousands. | Push filters and ranking into SQL when it matters. |
| 5 | **Drafting with a real Ollama model is untested end to end** | Unit tests use a fake model. | Run with `OLLAMA_MODEL` set and review the drafts. |
| 6 | **The web app has few tests** | The 8 tests cover library code. UI checks were done by hand in the browser. | Component tests for the pipeline drawer and opportunity detail, or a Playwright smoke test. |
| 7 | **`esbuild` override in the API** | `drizzle-kit` still depends on the abandoned `@esbuild-kit`, which asks for an `esbuild` with a known advisory. `package.json` overrides it to 0.25. | Remove the override once `drizzle-kit` drops `@esbuild-kit`. |
