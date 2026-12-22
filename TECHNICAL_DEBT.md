# Technical debt

Known weaknesses, why they exist, and what fixing them takes. Highest impact first.

| # | Item | Why it's here | Fix |
|---|---|---|---|
| 1 | **No login** | Single-user ADR. Safe only on this computer (see `docs/security/local-api.md`). | Phase 6: session auth before any hosting. |
| 2 | **No restore from backup** | Export shipped first: having a copy matters more than one-click restore. Today, restore means stopping the API and copying back `apps/api/.data`. | `POST /import` that replays the JSON into an empty database in one transaction, with a version check. |
| 3 | **Dev-tool advisories** (3 critical, 6 moderate in API; 3 critical, 3 moderate in web) | All in test and build tooling (`vitest` 2's `tinypool` and `@vitest/mocker`, old `esbuild` under `drizzle-kit` and Vite 5). None ships in the app, and the tinypool issue needs attacker-controlled worker options. Production audits: 0. | Vitest 4 needs Vite 6+. Upgrade Vite, Vitest and `@vitejs/plugin-react` together and recheck the UI. |
| 4 | **Supabase path untested since the drizzle 0.45 upgrade** | Tests run on PGlite with the real migrations. The `postgres-js` driver path (`npm run dev` with `DATABASE_URL`) hasn't been run against Supabase. | Run `npm run db:migrate` and a smoke test once Supabase is set up. |
| 5 | **Outreach daily limit can be exceeded by simultaneous requests** | The check and the insert run in one transaction at READ COMMITTED, so two "mark sent" requests at the same moment could both pass. One user clicking makes this near impossible. | Lock with `pg_advisory_xact_lock` or SERIALIZABLE in `actOnMessage`. |
| 6 | **Whole-table reads** | `/opportunities`, analytics and the dashboard load every row and filter in JS. Fine for thousands of postings; slow at hundreds of thousands. | Push filters and ranking into SQL when it matters. |
| 7 | **Drafting with a real Ollama model is untested end to end** | Unit tests use a fake model. | Run with `OLLAMA_MODEL` set and review the drafts. |
| 8 | **The web app has few tests** | The 8 tests cover library code. UI checks were done by hand in the browser. | Component tests for the pipeline drawer and opportunity detail, or a Playwright smoke test. |
