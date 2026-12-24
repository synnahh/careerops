# API overview (MVP)

Single-user, no auth (see ADR). Listens on 127.0.0.1; writes from other websites and non-local `Host` headers get 403 (see `docs/security/local-api.md`). All bodies validated with zod, with size caps from `src/limits.ts`; errors are `{ error }` (400 validation, 403 guard, 404, 409 conflict, 429 outreach limits, 502 upstream).

| Area | Endpoints |
|---|---|
| App | `GET /meta` (`{mode, draftingModel}`), `GET /dashboard` (everything the dashboard shows, in one read), `GET /export` (backup of every table, as a JSON download), `POST /import` (restore a backup into an empty database; 409 if any data exists, 50 MB limit) |
| Candidate | `GET/PUT /profile`, `PUT /profile/skills` (replaces set) |
| Search profiles | `GET/POST /search-profiles`, `GET/PUT/DELETE /search-profiles/:id` (delete = archive), `POST /:id/activate`, `POST /:id/rescore`, `POST /search-profiles/preview` (ranks with unsaved settings, saves nothing) |
| Opportunities | `GET /opportunities` (active postings ranked by active profile; `?q&minScore&status&searchProfileId&includeExcluded`), `GET /:id`, `PATCH /:id` (status: `REMOVED` dismisses, `ACTIVE` restores), `POST /opportunities` (manual), `POST /opportunities/import` |
| Discovery | `GET /discovery/sources` (which are set up, plus the active search's words and place), `POST /discovery/run {source, query?, where?}` |
| Applications | `GET/POST /applications`, `GET/PATCH /applications/:id`, `POST /:id/transition`, `GET /applications/transitions` |
| Resumes | `GET/POST /resumes`; attach with `PATCH /applications/:id {resumeVersionId}` |
| Outreach | `GET/POST /contacts`, `PATCH /contacts/:id`, `GET/POST /outreach`, `PATCH /outreach/:id`, `POST /outreach/:id/{approve,discard,mark-sent}`, `GET /outreach/:id/events`, `GET /outreach/quota` |
| Drafting | `POST /drafts {kind, applicationId, contactId?}` (returns text, saves nothing) |
| Analytics | `GET /analytics/summary` |

## Decisions

- **Scoring is deterministic** (`src/matching.ts`): five dimensions (keywords, location, salary, experience, recency) weighted by the search profile; every dimension returns a human-readable reason. Excluded terms zero the score and hide the posting from the ranked list. Unknown salary/location/level is neutral (0.5), not a penalty. Skill gaps come from the skill catalogue found in the posting vs. the candidate's skills. No LLM: nothing here needed one.
- **Terms match whole words** (`mentions()` in `src/matching.ts`), so "java" does not match "javascript".
- **Matches are persisted** in `opportunity_match` and recomputed on activate, profile edit, skill change, and every import/discovery run.
- **Import dedups** on `(source, source_job_id)`; material changes write an `opportunity_snapshot`; unchanged re-sightings only bump `last_seen_at`. A re-sighting reactivates an expired or closed posting but never one the user dismissed.
- **Review checkpoint is structural**: `SUBMITTED` is reachable only from `READY_FOR_REVIEW` (state machine). The tool never submits anything externally.
- **Discovery** is on-demand only, with no scheduler: Remotive and Adzuna both limit how much you can call them. Add sources by implementing `SourceAdapter` in `src/discovery.ts`. Every field from a job board is untrusted: checked, stripped of HTML, capped, and skipped if it doesn't fit.
- **Adzuna** (`/jobs/au/search`) needs `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`. A typed query must match every word; with none, any single word from the active search will do, minus its ruled-out words. Their descriptions stop at 500 characters, so scores rest on the start of the ad. Salaries marked `salary_is_predicted` are kept as a labelled note, not as pay. Their terms allow personal job search; showing listings to other people needs attribution, and behind a login needs a licence.
- **The desktop app is one program.** Electron starts `dist/dev.js --app`, which serves the built web app beside the API on one local port and stops when the window's pipe closes. `src/localData.ts` locks the data folder and writes the daily backup.
- **Local mode is Postgres in-process.** `npm run dev:local` saves PGlite files to `apps/api/.data` (`DATA_DIR` overrides); `npm run demo` is in-memory with invented data. Both run the real migrations.
- **Tests run on real Postgres semantics** via PGlite (partial unique indexes, identity columns) with the actual Drizzle migrations.
- **Outreach never sends.** No platform integration, so no platform automation terms are engaged. The user sends by hand and marks it sent. Rules: approval required (also a DB check constraint), editing voids approval, one unsent message per contact, 5 sends a day, 14-day per-contact cooldown, do-not-contact flag, event log.
- **Drafting is optional-LLM.** A template by default; a local Ollama model only if `OLLAMA_MODEL` is set, with template fallback. The job description is passed as untrusted data and the output is only ever text the user edits.
