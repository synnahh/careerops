# API overview (MVP)

Single-user, no auth (see ADR). All bodies validated with zod; errors are `{ error }` (400 validation, 404, 409 conflict, 502 upstream).

| Area | Endpoints |
|---|---|
| Candidate | `GET/PUT /profile`, `PUT /profile/skills` (replaces set) |
| Search profiles | `GET/POST /search-profiles`, `GET/PUT/DELETE /search-profiles/:id` (delete = archive), `POST /:id/activate`, `POST /:id/rescore` |
| Opportunities | `GET /opportunities` (ranked by active profile; `?q&minScore&status&searchProfileId`), `GET /:id`, `POST /opportunities` (manual), `POST /opportunities/import` |
| Discovery | `GET /discovery/sources`, `POST /discovery/run {source, query}` |
| Applications | `GET/POST /applications`, `GET/PATCH /applications/:id`, `POST /:id/transition`, `GET /applications/transitions` |
| Analytics | `GET /analytics/summary` |

## Decisions

- **Scoring is deterministic** (`src/matching.ts`): five dimensions (keywords, location, salary, experience, recency) weighted by the search profile; every dimension returns a human-readable reason. Excluded terms zero the score and hide the posting from the ranked list. Unknown salary/location/level is neutral (0.5), not a penalty. Skill gaps come from the skill catalogue found in the posting vs. the candidate's skills. No LLM: nothing here needed one.
- **Matches are persisted** in `opportunity_match` and recomputed on activate, profile edit, skill change, and every import/discovery run.
- **Import dedups** on `(source, source_job_id)`; material changes write an `opportunity_snapshot`; unchanged re-sightings only bump `last_seen_at`.
- **Review checkpoint is structural**: `SUBMITTED` is reachable only from `READY_FOR_REVIEW` (state machine). The tool never submits anything externally.
- **Discovery** is on-demand only. The Remotive adapter hits their public API; their terms ask for attribution and very low request volume, so there is no scheduler. Add sources by implementing `SourceAdapter` in `src/discovery.ts`.
- **Tests run on real Postgres semantics** via PGlite (partial unique indexes, identity columns) with the actual Drizzle migrations.
