# Data model decisions (ratified 2026-10-28)

Schema: `apps/api/src/db/schema.ts`. Migrations: `apps/api/drizzle/`. Full conceptual model lives in the Obsidian vault (CareerOps / Build / Core Data Model).

1. Surrogate keys everywhere; no `owner_id` (single-user).
2. Two-level weighting: per-term weight plus five per-dimension weights on `search_profile`.
3. Opportunity dedup: unique `(source, source_job_id)`, update in place, snapshot on material change. Cross-source dedup deferred (`canonical_opportunity_id` is the hook).
4. Manual applications create an Opportunity with `source = 'MANUAL'`; `application.opportunity_id` is NOT NULL; at most one non-terminal application per opportunity.
5. `application.state` plus append-only `application_state_change`. Transitions are validated in `src/applicationState.ts`.
6. bigint identity primary keys.
7. `discovery_run` is deferred to Phase 1.
8. `search_profile.salary_currency` defaults to AUD; `opportunity.salary_currency` is nullable with no default.

## Stack and layout

Supabase Postgres, Fastify + TypeScript + Drizzle (`apps/api`), React + Vite (`apps/web`). Flat repo, no workspaces.
