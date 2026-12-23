# Technical debt

Known weaknesses, why they exist, and what fixing them takes. Highest impact first.

| # | Item | Why it's here | Fix |
|---|---|---|---|
| 1 | **No login** | Single-user ADR. Safe only on this computer (see `docs/security/local-api.md`). | Phase 6: session auth before any hosting. |
| 2 | **Never run against Supabase itself** | CI is set up to run the production driver on a real Postgres 17 server, but Supabase's connection pooler is its own thing. | Run `npm run db:migrate` and a smoke test once Supabase is set up. |
| 3 | **Whole-table reads** | `/opportunities`, analytics and the dashboard load every row and filter in JS. Fine for thousands of postings; slow at hundreds of thousands. | Push filters and ranking into SQL when it matters. |
| 4 | **AI drafting isn't safe to use yet** | Tried on 2026-12-23 with `qwen3-abliterated:8b`. It listed skills the job didn't ask for. With a hostile job description it invented a project with a made-up result and obeyed the text hidden in the posting. It's off unless `OLLAMA_MODEL` is set, and nothing is ever sent automatically. | On hold by choice. Before turning it on: check output against the profile, reject invented claims, and retest with a hostile posting. |
| 5 | **Browser tests cover the main flows only** | 11 tests: page loads, job search, failed and overlapping saves, skill links, interview dates, phone width and first run, dismiss and restore, pipeline, outreach approval, backup and restore. Search editing, drag and drop, themes and phone layouts are still checked by hand. | Add a test whenever one of these changes. |
| 6 | **`esbuild` override in the API** | `drizzle-kit` still depends on the abandoned `@esbuild-kit`, which asks for an `esbuild` with a known advisory. `package.json` overrides it to 0.25. | Remove the override once `drizzle-kit` drops `@esbuild-kit`. |
| 7 | **Closed Adzuna ads stay listed** | A search returns only the newest 50, so an ad that is missing may still be open. Old ones sink as their freshness falls, but nothing removes them. The same job advertised twice also shows twice. | Once real postings are in: hide Adzuna ads past a set age, and group matching title, company and place. |
