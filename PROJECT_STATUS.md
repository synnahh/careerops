# Project status

_Last checked against the code: 2026-12-22._

## Where it stands

A working single-user app for running a job search: find and score postings, move applications through a pipeline with a required review step, plan outreach that you send yourself, and see what's working. It runs on your computer with no setup (`npm run dev:local`) or on invented data (`npm run demo`).

| Area | State | Verified by |
|---|---|---|
| Discovery: Remotive, JSON import, manual entry | Done | API tests (fake feed); Remotive not called live in CI |
| Explainable scoring and skill gaps | Done | API tests |
| Search profiles with live ranking preview | Done | API tests, browser |
| Pipeline with required review before submit | Done | API tests, browser drag and drop |
| Outreach: approval, 5 a day, 14-day cooldown, never sends | Done | API tests, browser |
| Drafting: template, or local Ollama | Template done; Ollama path tested with a fake model only | API tests |
| Dashboard and analytics | Done | API tests, browser |
| Local security: CSRF, DNS rebinding, localhost only | Done | API tests, browser attack check |
| Backup and restore | Done. Restore only into an empty database, all or nothing | API round-trip tests; browser checks of download and of refusals |
| Saved local mode | Done | Restart test, including a hard kill |
| Supabase / hosted Postgres | Code path exists, untested since the drizzle 0.45 upgrade | — |
| Login | Not built (by design so far) | — |

Checks on the last commit: API 56 tests, web 8 tests, lint, types and build all pass. `npm audit`: 0 in both apps, dev tools included.

## Roadmap

Ordered by value. "Next" is what makes the biggest difference now.

1. **Next: browser tests for the main flows.** UI checks are still done by hand ([TECHNICAL_DEBT.md](TECHNICAL_DEBT.md) #6).
2. **Close the outreach limit race** (#3).
3. **Supabase smoke test.** Needs a Supabase project and `DATABASE_URL` from Rob (#2).
4. **Real Ollama drafting check.** Needs Ollama running with a model (#5).
5. **Phase 6: login,** only if CareerOps will ever be hosted.
6. **More job sources,** each behind the `SourceAdapter` interface, respecting each site's terms.

## Related docs

- [CHANGELOG.md](CHANGELOG.md): what changed, and when
- [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md): known weaknesses and fixes
- [docs/architecture/api.md](docs/architecture/api.md): endpoints and design decisions
- [docs/security/local-api.md](docs/security/local-api.md): how the local API is protected
- [PHASE_0_SUMMARY.md](PHASE_0_SUMMARY.md): historical Phase 0 plan
