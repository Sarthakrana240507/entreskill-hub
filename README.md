# EntreSkill Hub — Skill-to-Startup Enablement Platform

EntreSkill Hub helps people with practical skills — tailoring, food preparation, repair services, handicrafts, digital
skills, and more — turn that skill into a real, structured micro-business. It matches users to relevant business ideas,
gives them a phased launch roadmap, curates learning resources, and connects them with verified mentors.

This repository contains the complete, working implementation: a Next.js frontend, an Express.js + PostgreSQL backend,
an automated test suite, and full project documentation.

## Live Deployment

| Part | URL |
| --- | --- |
| Frontend (Vercel) | https://frontend-ashen-tau-12.vercel.app/ |
| Backend API (Render) | https://entreskill-hub-api-mqlt.onrender.com/api/v1 |
| Source (GitHub) | https://github.com/Sarthakrana240507/entreskill-hub |

Both parts redeploy automatically on every push to `main`:

- **Backend** — Render builds from this repo (`render.yaml`) and runs `prisma migrate deploy`.
- **Frontend** — the Vercel project `frontend` is connected to this GitHub repository (production branch `main`,
  Root Directory `frontend`). `NEXT_PUBLIC_API_URL` is configured in the Vercel project settings, not in the repo.

## Project Structure

```
EntreSkillHub/
├── backend/              Express.js REST API (Node 20, Prisma, PostgreSQL)
├── frontend/             Next.js 16 application (React 18, Tailwind CSS)
├── docs/                 Engineering docs (Markdown) and the original project documents (see below)
├── e2e/                  Real-browser end-to-end suite (local database only)
├── render.yaml           One-click Render deployment blueprint (backend + DB)
├── .github/workflows/    CI pipeline (lint, test, build, type check on every push)
└── README.md             You are here
```

## Quick Start (Local Development)

### 1. Backend

```bash
cd backend
cp .env.example .env        # edit DATABASE_URL to point at your local/cloud Postgres
npm install
npx prisma migrate dev --name init
npm run seed                # creates demo accounts + sample business ideas
npm run dev                 # http://localhost:5000
```

Demo accounts created by the seed script (password for all: `Password1`):

| Role   | Email                       |
|--------|------------------------------|
| Admin  | admin@entreskillhub.com      |
| Mentor | mentor@entreskillhub.com     |
| User   | user@entreskillhub.com       |

API documentation (Swagger UI) is available at `http://localhost:5000/api-docs` once the backend is running (off in production unless `ENABLE_API_DOCS=true`).

### 2. Frontend

```bash
cd frontend
cp .env.example .env.local  # NEXT_PUBLIC_API_URL should point at the backend above
npm install
npm run dev                 # http://localhost:3000
```

## Running Tests

```bash
cd backend
cp .env.test.example .env.test   # set TEST_DATABASE_URL to a LOCAL database whose name contains "test"
npx prisma migrate deploy        # with DATABASE_URL set to that same database
npm test                         # 17 suites, 370 tests; add -- --coverage for a report
npm run docs:check               # every route is documented in the OpenAPI file

cd ../frontend && npm test       # component, form and route-guard tests (Vitest)

cd ../e2e && npm install && npm run suite   # real-browser checks on a throw-away local database
```

The backend tests create and delete real rows, so `backend/jest.setup.js` **refuses to run** unless the database is
local and its name contains `test`. They never read `backend/.env`. See [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md).

## Deployment

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): configuration, first-time setup, releasing a change, the read-only
smoke test, database migrations, Docker and troubleshooting. A push to `main` deploys to production.

## Documentation

### Engineering documents (Markdown, kept current with the code)

| Document | Contents |
|---|---|
| [`docs/PROJECT_AUDIT.md`](docs/PROJECT_AUDIT.md) | Current baseline: build/test results, live-site check, feature status, security review |
| [`docs/BUG_TRACKER.md`](docs/BUG_TRACKER.md) | Every issue with severity, root cause, fix and test; open and fixed |
| [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md) | Phase 0–9 plan with what is done and what is left |
| [`docs/EXISTING_ARCHITECTURE.md`](docs/EXISTING_ARCHITECTURE.md) | System, API, database, frontend and deployment architecture |
| [`docs/AUDIT_HISTORY.md`](docs/AUDIT_HISTORY.md) | Log of the earlier audit and fix phases |
| [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) | Learner, mentor and admin walkthrough of the current app |
| [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) | Every endpoint, generated from the OpenAPI file (Swagger UI at `/api-docs` locally) |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Configuration, release steps, smoke test, migrations, Docker |
| [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) | What is tested, how, and the results |
| [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md) | Security review: IDOR, privilege escalation, mass assignment, accepted risks |
| [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md) | What the product does not do yet, and risks accepted at release |

### Original project documents

These `.docx` files in `docs/` were written before the later fixes, so treat the Markdown documents above as the source of truth where they differ:

| Document | Contents |
|---|---|
| `PRD.docx` | Product Requirements Document — goals, scope, personas, features |
| `SRS.docx` | Software Requirements Specification — detailed functional/non-functional requirements |
| `Technical_Report.docx` | Architecture, ER diagram, recommendation engine design, security |
| `API_Documentation.docx` | Full REST API reference (also live at `/api-docs` on the backend) |
| `Deployment_Guide.docx` | Step-by-step deployment instructions |
| `User_Guide.docx` | End-user walkthrough |
| `Admin_Guide.docx` | Admin moderation & curation walkthrough |
| `Mentor_Guide.docx` | Mentor application & engagement walkthrough |
| `Test_Report.docx` | Test plan, coverage, and requirements traceability matrix |

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 18, Tailwind CSS, Axios
- **Backend:** Node.js 20, Express.js 4, Zod 4 validation, JWT auth, Winston logging
- **Database:** PostgreSQL, accessed via Prisma ORM
- **Testing:** Jest, Supertest (backend), Vitest and Testing Library (frontend), Playwright-driven Chrome (browser suite)
- **CI/CD:** GitHub Actions
- **Deployment targets:** Vercel (frontend), Render/any Node host + Dockerfile (backend), any managed Postgres

## Key Design Decision: Explainable Recommendations

Rather than a black-box ML model, the recommendation engine (`backend/src/utils/recommendationEngine.js`) uses a
transparent, weighted scoring formula — skill match (60%), interest overlap (25%), feasibility fit (15%) — so every
match score shown to a user can be explained and acted on. See the Technical Report for full details.

## License

MIT
