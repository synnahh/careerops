# Project status

_Last checked against the code: 2026-12-24._

## Where it stands

A working single-user app for running a job search: find and score postings, move applications through a pipeline with a required review step, plan outreach that you send yourself, and see what's working. It runs on your computer with no setup (`npm run dev:local`) or on invented data (`npm run demo`).

| Area | State | Verified by |
|---|---|---|
| Discovery: Remotive, JSON import, manual entry | Done | API tests (fake feed); Remotive not called live in CI |
| Desktop app with daily backups | Done on Windows; not tried on Mac or Linux | `npm test` in `apps/desktop` drives the real app: open, save, close, reopen, crash. Not in CI |
| Discovery: Australian jobs from Adzuna | Built, waiting for a key | API and browser tests with sample data. Only the wrong-key reply was checked against the live API |
| Explainable scoring and skill gaps | Done | API tests |
| Search profiles with live ranking preview | Done | API tests, browser |
| Pipeline with required review before submit | Done | API tests, browser drag and drop |
| Outreach: approval, 5 a day, 14-day cooldown, never sends | Done | API tests, browser |
| Drafting from a template | Done | API tests |
| Drafting with local AI | On hold. A real model invented facts and obeyed a hostile posting | Tried by hand 2026-12-23 |
| Dashboard: what needs you, next two weeks, who's gone quiet | Done | API tests, browser tests, checked by eye in both themes at desktop, tablet and phone widths |
| Local security: CSRF, DNS rebinding, localhost only | Done | API tests, browser attack check |
| Backup and restore | Done. Restore only into an empty database, all or nothing | API round-trip tests, browser test |
| Saved local mode | Done | Restart test, including a hard kill |
| Supabase / hosted Postgres | Tests written for a real Postgres 17 server, run in CI. Supabase itself untested | CI only |
| Login | Not built (by design so far) | — |

Checks on the last commit: API 68 tests (plus 2 that need a Postgres server and run in CI), web 10 tests, 11 browser tests, lint, types and build all pass. `npm audit`: 0 in both apps, dev tools included.

## Roadmap

Ordered by value. "Next" is what makes the biggest difference now.

1. **Supabase smoke test.** Needs a Supabase project and `DATABASE_URL` from Rob ([TECHNICAL_DEBT.md](TECHNICAL_DEBT.md) #2).
2. **First real Adzuna search.** Needs a free key from Rob. Then check pay, places and duplicates against real postings.
3. **Phase 6: login,** only if CareerOps will ever be hosted.

## Related docs

- [CHANGELOG.md](CHANGELOG.md): what changed, and when
- [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md): known weaknesses and fixes
- [docs/architecture/api.md](docs/architecture/api.md): endpoints and design decisions
- [docs/security/local-api.md](docs/security/local-api.md): how the local API is protected
- [PHASE_0_SUMMARY.md](PHASE_0_SUMMARY.md): historical Phase 0 plan
