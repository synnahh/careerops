# Local API threat model

CareerOps is single-user with no login (ADR, Phase 0). The API holds a job search: profile, applications, contacts and messages. These protections keep it to the user's own browser on the user's own computer.

| Threat | Protection | Where |
|---|---|---|
| Another device on the network reads or changes data | API listens on `127.0.0.1` by default (`HOST`). `npm run dev:local` and `npm run demo` always do. | `src/config.ts`, `src/server.ts`, `src/dev.ts` |
| A website the user visits sends a write to `localhost:3000` (CSRF). Requests with no body, such as `POST /outreach/:id/approve`, need no CORS preflight, so CORS alone would not stop them. | Writes are refused with 403 before any handler runs if they carry an `Origin` other than the web app's, or if the browser marks them `Sec-Fetch-Site: cross-site`. Requests with neither header (curl, scripts) are allowed: they already run as the user. | `src/guard.ts` |
| DNS rebinding: a hostile domain re-points to `127.0.0.1` so the page becomes "same origin" and can read everything | Only `localhost`, `127.0.0.1` and `[::1]` are accepted as `Host` (more via `ALLOWED_HOSTS`, with or without a port). | `src/guard.ts` |
| Another site reads API responses | CORS allows only the web app, by any local name on its port. | `src/app.ts` |
| Huge or malformed input exhausts memory or stores junk | Every string, list and number has a cap; Fastify's 1 MB body limit applies. | `src/limits.ts`, route schemas |
| A stored link runs script when opened | API accepts only `http`/`https` posting links; the web also checks with `safeUrl` before rendering. | `src/limits.ts`, `apps/web/src/lib/format.ts` |
| A job board sends hostile or broken data | Each job is validated, oversized fields are cut, unsafe links dropped, bad items skipped; requests time out after 20 s. | `src/discovery.ts` |
| A job description tells the drafting model what to do (prompt injection) | The description is marked as untrusted data in the prompt, and output is only text for the user to edit. Nothing is sent automatically. | `src/drafting.ts` |
| Data loss | Profile page downloads a full JSON backup (`GET /export`), read in one repeatable-read transaction so related rows agree, and restores one (`POST /import`) only into an empty database, so a restore can never overwrite data. Local data lives in `apps/api/.data`; copy that folder while the API is stopped for a byte-exact backup. | `src/backup.ts` |

## Not covered

- **Exposing the API beyond this computer.** Set `HOST=0.0.0.0` only behind a proxy that authenticates. There is no login in the app itself (Phase 6).
- **Other programs running as the same user** can read `apps/api/.data` and call the API. A local app can't defend against that.
