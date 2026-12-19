<div align="center">

# 🧭 CareerOps

**Career discovery, applications, outreach and analytics — in one platform.**

![Status](https://img.shields.io/badge/status-Phase%200%20Foundations-orange)
![Structure](https://img.shields.io/badge/structure-flat-8A2BE2)
![Portfolio](https://img.shields.io/badge/type-flagship%20portfolio-0A66C2)

```
DISCOVER  →  MATCH  →  APPLY  →  REACH OUT  →  MEASURE
```

</div>

---

## 📍 Status

> **MVP built (Phases 1–3 + analytics).** Discovery (Remotive adapter + manual/JSON import), deterministic explainable match scoring, a search-profile switcher, an application pipeline with a state machine and non-skippable review step, and an analytics summary. **Not built:** Outreach (Phase 4, needs platform ToS research first), AI-assisted drafting, auth (single-user by ADR).

## ▶️ Run it

```bash
# API with in-memory Postgres (no setup, data resets on restart)
cd apps/api && npm install && npm run dev:local
# Web
cd apps/web && npm install && npm run dev
```

For persistence: set `DATABASE_URL` in `apps/api/.env`, `npm run db:migrate`, then `npm run dev`.

## 🗂️ Structure

```
CareerOps/
├── apps/
│   ├── api/              🔌 Fastify + Drizzle: profiles, search profiles, opportunities, discovery, matching, applications, analytics
│   └── web/              🖥️ React + Vite: dashboard, opportunities, pipeline, search profiles, candidate profile + skills
├── docs/
│   ├── architecture/     🏛️ data model decisions, ADRs
│   └── security/         🔐 secrets handling
└── .github/workflows/    ⚙️ CI: lint, typecheck, test, secret scan
```

## 🛠️ How it's built

- **Rob owns every decision.** Implementation was handed to Claude on 2026-11-05 and the MVP built 2026-12-19; design choices are recorded in `docs/architecture/`.

## 📚 Reference

| Resource | Location |
|---|---|
| Phase 0 summary | [`PHASE_0_SUMMARY.md`](PHASE_0_SUMMARY.md) |
| Operating mode source of truth | `D:\Work\AI\Prompts\GitHub\career-tool` |
| Project knowledge, decisions and roadmap | Obsidian vault → `01 - PROJECTS\CareerOps\` |

---

<div align="center">

*Built deliberately, one phase at a time.* 🚀

</div>
