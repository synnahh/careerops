# Secrets handling

**Decision:** `.env` files locally (gitignored) + the host's and GitHub's built-in secret stores. No external secrets manager at this scale.

## Where each secret lives

| Secret | Local | CI | Production |
|---|---|---|---|
| `DATABASE_URL` (pooled Supabase Postgres) | `apps/api/.env` | GitHub Actions secret (only if CI needs a DB) | Render/Fly secret |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` (optional job search) | `apps/api/.env` | GitHub Actions secret | Render/Fly secret |
| `VITE_API_URL` | `apps/web/.env` | n/a | Netlify env var (public, not a secret) |

Anything prefixed `VITE_` ships to the browser. Never put a secret there.

## Guardrails

1. `.env` and `.env.*` are gitignored; only `.env.example` templates are committed.
2. `apps/api/src/config.ts` is the only reader of `process.env`. It validates with Zod and fails fast, naming fields but never echoing values.
3. CI runs gitleaks on every push. Also enable GitHub secret scanning and push protection in repo settings.
4. API uses plain Postgres via Drizzle with the pooled connection string. There is no Supabase service-role key in this system; do not add one without an ADR.
5. Logger redacts `authorization` and `cookie` headers. Never log `DATABASE_URL`. Adzuna takes its key in the web address, so never log or show an Adzuna request URL. Errors from `src/discovery.ts` leave it out, and a test checks that.
6. Secrets never go in Obsidian, issues, or commit messages.

## Rotation

- **DATABASE_URL:** reset the DB password in Supabase, update `.env`, the Render/Fly secret, and any CI secret, then redeploy.
- **Adzuna keys:** replace them in your Adzuna developer account, then update `.env`.
- **If a secret is committed:** rotate it first, then remove it from history. Assume it is compromised the moment it is pushed.
