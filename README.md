<div align="center">

# 🧭 CareerOps

**Career discovery, applications, outreach and analytics — in one platform.**

![Status](https://img.shields.io/badge/status-Phases%201--5%20built-0b7d5c)
![Structure](https://img.shields.io/badge/structure-flat-8A2BE2)
![Portfolio](https://img.shields.io/badge/type-flagship%20portfolio-0A66C2)

```
DISCOVER  →  MATCH  →  APPLY  →  REACH OUT  →  MEASURE
```

</div>

---

## 📍 Status

> **Phases 1–5 built.** Discovery, explainable match scoring, application pipeline with a non-skippable review step, resume versions, drafting help, an outreach CRM with an approval queue and rate limits, and analytics. **Not built:** login (Phase 6). It's single-user by ADR and listens on this computer only; see [`docs/security/local-api.md`](docs/security/local-api.md) before exposing it. Current state: [`PROJECT_STATUS.md`](PROJECT_STATUS.md).

Drafting uses a plain template by default. Set `OLLAMA_MODEL` in `apps/api/.env` to rewrite drafts with a local model. CareerOps never sends messages or submits applications.

Australian job search uses [Adzuna](https://www.adzuna.com.au) and needs a free key: [register](https://developer.adzuna.com/signup), then set `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` in `apps/api/.env`. The demo never uses it.

## ▶️ Run it

**The app** (Node 22.13 or newer):

```bash
cd apps/api && npm install
cd ../web && npm install
cd ../desktop && npm install
npm start           # builds, then opens CareerOps on your own data
npm run shortcut    # Windows: puts CareerOps on your desktop
```

Your data is saved in `apps/api/.data`, with a daily backup in `apps/api/.data-backups`. After changing code, run `npm start` again to rebuild.

**For development, or to try it with made-up data:**

```bash
# API: pick one
cd apps/api && npm install
npm run demo        # fictional data, resets on every start
npm run dev:local   # your data, saved to apps/api/.data (no database to set up)

# Web, in a second terminal
cd apps/web && npm install && npm run dev
```

Then open http://localhost:5173.

To use Supabase or another Postgres instead: set `DATABASE_URL` in `apps/api/.env`, run `npm run db:migrate`, then `npm run dev`.

## ✨ What's in the app

- **Dashboard:** what needs you now, the next two weeks, who's gone quiet, where applications go, weekly pace, skills employers ask for, and which resume or search gets interviews.
- **Opportunities:** ranked postings with the reason for every score. Search Australian jobs (Adzuna) and remote jobs (Remotive), import a file, or add one by hand.
- **Pipeline:** drag a card between stages. Only allowed moves accept a drop, and closing asks first.
- **Searches:** change keywords or weights and watch the ranking update before you save.
- **Outreach:** approve, send yourself, mark as sent.
- **Profile:** your skills, resume versions, and one-click backup and restore of all your data.
- **Everywhere:** Ctrl+K search, light and dark themes, phone and tablet layouts.

## 🗂️ Structure

```
CareerOps/
├── apps/
│   ├── api/              🔌 Fastify + Drizzle: profiles, search profiles, opportunities, discovery, matching, applications, analytics
│   ├── desktop/          🖥️ Electron window that runs the other two as one app
│   └── web/              🖥️ React + Vite: dashboard, opportunities, pipeline, searches, outreach, profile
├── docs/
│   ├── architecture/     🏛️ data model decisions, ADRs
│   └── security/         🔐 secrets handling
└── .github/workflows/    ⚙️ CI: lint, typecheck, test, secret scan
```

## 🛠️ How it's built

- **Rob owns every decision.** Implementation was handed to Claude on 2026-11-05 and the MVP built 2026-12-19 and the interface redesigned 2026-12-21; design choices are recorded in `docs/architecture/`.

## 📚 Reference

| Resource | Location |
|---|---|
| Status and roadmap | [`PROJECT_STATUS.md`](PROJECT_STATUS.md) |
| Changes | [`CHANGELOG.md`](CHANGELOG.md) |
| Known weaknesses | [`TECHNICAL_DEBT.md`](TECHNICAL_DEBT.md) |
| Security model | [`docs/security/local-api.md`](docs/security/local-api.md) |
| Phase 0 summary (historical) | [`PHASE_0_SUMMARY.md`](PHASE_0_SUMMARY.md) |
| Operating mode source of truth | `D:\Work\AI\Prompts\GitHub\career-tool` |
| Project knowledge, decisions and roadmap | Obsidian vault → `01 - PROJECTS\CareerOps\` |

---

<div align="center">

*Built deliberately, one phase at a time.* 🚀

</div>
