# Changelog

Newest first. Dates are when the work was committed.

## 2026-12-24: CareerOps is a desktop app
- **One window, one double-click.** `apps/desktop` starts the API, shows the app on your own data and stops everything when you close it. No terminals.
- **A backup every day** you use it, in `apps/api/.data-backups`. The newest 14 are kept. Restore one from Profile.
- Only one program can use your data at a time, so two copies can't damage it.
- Job ads open in your normal browser. The CareerOps menu opens the job search key file and the backups folder.

## 2026-12-23: Australian job search
- **Find jobs searches Adzuna** for Australian postings: what and where, or leave "what" empty to use the words in your active search. Newest 50 from the last 30 days, within 50 km.
- Needs a free Adzuna key in `apps/api/.env`. Find jobs shows the steps until one is set. Built and tested with sample data; not yet run with a real key.
- Pay that Adzuna only guessed is labelled as an estimate and never counts towards the score.
- Graduate, junior and senior roles are recognised from a clear job title, so the level part of the score works for searched jobs.

## 2026-12-23: a dashboard that tells you what to do next
- **Needs you** leads, with the most urgent item as one clear starting point. It also asks how an interview went once it's over.
- **Next two weeks:** interviews, reminders and closing dates on a 14-day strip and list.
- **Waiting to hear back:** how long each application has been quiet, against how long replies usually take you.
- Weekly chart shows interviews beside applications sent. Click a skill to see the postings that mention it.
- **Next step and date** on every application (migration `0002_next_step`, adds two empty columns). Older backups still restore.
- The page refreshes when you come back to a tab left open.

**Fixes**
- "Today" and "this week" were worked out in UTC. In Sydney, closing dates read a day too far away until late morning, and Monday-morning applications counted in the week before.
- An application ready for review now warns when its posting is about to close.
- Template letters claimed Java for JavaScript jobs. Skills now match whole words.
- If a save fails, the application panel stays open with your text in it. Escape used to hide it.
- Notes and dates save in order, so an older save can't overwrite a newer one.

## 2026-12-22: outreach locking and tests
- Outreach changes now run one at a time. Two sends at the same moment can no longer both pass the daily limit, and an edit can't slip in under an approval.
- `npm run test:e2e` in `apps/web`: 5 browser tests of the main flows, using the installed Chrome.
- Tests for the production Postgres driver, run when `TEST_DATABASE_URL` is set (CI sets it).

## 2026-12-22: tooling
- Vite 5 → 6 and Vitest 2 → 4 in both apps, plus an override for the old `esbuild` under `drizzle-kit`. `npm audit` is now 0 in both apps, dev tools included.
- API tests copy one migrated database instead of replaying every migration for each test: 12 s → 5.5 s on the same machine.

## 2026-12-22: hardening and restore (`7528cb3`, `1d1c1be`)

**Security**
- Write requests from any other website are refused (CSRF), checked by `Origin` with `Sec-Fetch-Site` as a backstop. Before this, a page you visited could approve, discard or mark outreach as sent, or switch your active search, because those requests need no CORS preflight.
- Only local host names are answered, which blocks DNS rebinding.
- The production server (`npm start`) listens on `127.0.0.1` unless `HOST` says otherwise. It used to listen on every network interface.
- Every input has size limits. Posting links must be `http` or `https`.
- Job-board data is validated field by field and times out after 20 s.
- `drizzle-orm` 0.36 → 0.45 and `zod` 3 → 4, clearing both high-severity production advisories. `drizzle-kit` 0.28 → 0.31.

**Fixes**
- A dismissed posting no longer comes back when discovery sees it again.
- Opening the app as `[::1]` or `127.0.0.1` instead of `localhost` no longer breaks loading and saving.
- Database constraint errors keep mapping to 400/409 after the drizzle upgrade (it now wraps driver errors).

**Added**
- Second-opinion review by Codex; its accepted findings are fixed (missing-Origin backstop, `ALLOWED_HOSTS` with ports, consistent export snapshot).
- Profile → Your data → Download a backup (`GET /export`, every table as JSON) and Restore a backup (`POST /import`). Restore only runs into an empty database, keeps ids, and rolls back completely if any row is bad.
- Opportunities → Show dismissed, with Restore.

**Tests:** API 34 → 56, all passing. Web 8, all passing.

## 2026-12-21: interface redesign (`52b1993`)
Dashboard, drag-and-drop pipeline, live search ranking, Ctrl+K, light and dark themes, phone and tablet layouts. `npm run demo` (invented data) and persistent `npm run dev:local`. Whole-word term matching.

## 2026-12-21: outreach and drafting (`43eedeb`)
Outreach queue with approval, daily limit and cooldown (never sends). Resume versions. Drafting from a template, or a local Ollama model if configured.

## 2026-12-19: MVP (`4260316`, `410e0db`)
Discovery (Remotive, import, manual), explainable scoring, application pipeline with a required review step, analytics, profile and skills editor.

## 2026-10-19: Phase 0 (`74c9078`)
Scaffolding, schema and migrations, CI with secret scanning.
