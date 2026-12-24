# EntreSkill Hub — Project Audit (Phase 0 baseline)

- **Audit date:** 2026-12-24
- **Commit audited:** `6e54f81` on `main` (in sync with `origin/main`)
- **Method:** repository inspection, the previous audit's findings re-checked against the code, every baseline command re-run, and read-only requests against the deployed site and API.
- **Scope rule:** audit only. No application code was changed in this phase.
- **Companion documents:** [BUG_TRACKER.md](BUG_TRACKER.md) · [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) · [EXISTING_ARCHITECTURE.md](EXISTING_ARCHITECTURE.md) · [AUDIT_HISTORY.md](AUDIT_HISTORY.md)

## 1. Summary

The application is a working, coherent full-stack app. Backend and frontend install, lint, type-check, build and pass all tests. The deployed frontend and API are live and healthy, and CORS between them is correct.

The earlier audit found serious defects (role self-escalation, notification IDOR, silent logout after 15 minutes, mentor approval not granting a role, refresh-token collisions). **Those are fixed and covered by tests.**

Three areas still keep it from being production-ready:

1. **Dependencies.** 16 backend and 7 frontend advisories remain. Next.js `14.2.5` has a critical advisory and a same-major patch exists (`14.2.35`).
2. **Feature completeness.** Much of the existing API has no frontend. The learner cannot ask a mentor a question, request a session, mark a resource complete, see notifications, or send feedback or reports. Mentors cannot upload resources. Admin-created ideas cannot carry skills, interests or a roadmap.
3. **Infrastructure hygiene.** CI runs Node 18 with no audit or typecheck step, the backend Docker build has no `.dockerignore`, and the 10 `.docx` documents predate the fixes.

## 2. Repository and Git state

| Item | Finding |
|---|---|
| Branch | `main`, tracking `origin/main` |
| Remote | `https://github.com/Sarthakrana240507/entreskill-hub.git` (fetch and push) |
| Working tree | Clean at start of this phase |
| History | 11 commits, no force-push, no deleted branches |
| Tracked secrets | None. Only `.env.example` and `.env.test.example` files are tracked. `.env`, `.env.test`, `.env.local` are git-ignored (verified with `git check-ignore`). |

## 3. Technology stack — verified against the code

| Layer | Brief says | Code shows |
|---|---|---|
| Frontend | Next.js 14, React 18, TypeScript, Tailwind, Axios, Lucide | Next.js `14.2.5` (App Router), React `^18.3.1`, TypeScript `^5.5.4`, Tailwind `^3.4.7`, Axios `^1.7.7` |
| Backend | Node, Express, JavaScript, Zod, JWT | Express `^4.21`, Zod `^3.23`, `jsonwebtoken`, `bcrypt`, `helmet`, `express-rate-limit`, Winston |
| Database | PostgreSQL + Prisma | Prisma `^5.20`, 25 models, 8 enums, 3 migrations |
| Testing | Jest, Supertest | Jest + Supertest, 8 suites, 108 tests |
| CI/CD | GitHub Actions, Vercel, Render | `.github/workflows/ci.yml`, Vercel project `frontend` (Git-connected), Render blueprint `render.yaml` |

The stack matches the brief. One difference: frontend Zod is a declared dependency but forms validate by hand. See BUG-N11.

## 4. Baseline results (executed 2026-12-24)

Backend tests ran only against the local database `entreskill_hub_test`. The remote Neon database was not contacted. `jest.setup.js` refuses any non-local or non-"test" database.

| Check | Command | Result |
|---|---|---|
| Prisma schema | `npx prisma validate` | ✅ valid |
| Migrations | `prisma migrate status` (test DB) | ✅ 3 migrations, up to date |
| Backend lint | `npm run lint` | ✅ 0 errors, 0 warnings |
| Backend tests | `npm test` | ✅ **108/108** passed, 8/8 suites |
| Frontend typecheck | `npx tsc --noEmit` | ✅ clean |
| Frontend lint | `npm run lint` | ✅ no warnings or errors |
| Frontend build | `npm run build` | ✅ 20/20 static pages, 19 app routes |
| Backend `npm audit --omit=dev` | | ❌ 16 vulnerabilities (3 critical, 7 high, 6 moderate) |
| Frontend `npm audit --omit=dev` | | ❌ 7 vulnerabilities (1 critical, 6 high) |

Dependency advisories, by direct package:

| Package | Severity | Fix | Breaking? |
|---|---|---|---|
| `next` 14.2.5 | critical | `14.2.35` | No (same major) |
| `axios` | high | patch update | No |
| `compression`, `js-yaml`, `morgan`, `swagger-jsdoc` | high/moderate | patch updates | No |
| `zod` 3.x | high | `4.x` | **Yes** (major, API changes) |
| Transitives (`tar` via `bcrypt`, `cross-spawn`, `proxy-addr`, `body-parser`, `brace-expansion`, `fast-uri`, `postcss`, `nanoid`) | up to critical | resolved by lockfile refresh | No |

## 5. Deployed application vs. source

All checks were read-only GETs. No account was registered and nothing was written to the live database.

| Check | Result |
|---|---|
| Frontend `/`, `/login`, `/register`, `/ideas`, `/resources`, `/mentors`, `/dashboard`, `/admin` | ✅ 200 |
| Frontend unknown route `/nope` | ✅ 404 (custom `not-found` page) |
| API `GET /health` | ✅ 200 `{"status":"ok"}` |
| API `GET /health/ready` | ✅ 200 `{"database":"up"}` — Render ↔ PostgreSQL works |
| API `GET /api/v1/ideas?limit=2` | ✅ 200 with seeded catalogue data (live DB holds real rows) |
| API `GET /api/v1/profile/skills` | ✅ 200 |
| CORS from the Vercel origin | ✅ `access-control-allow-origin` equals the frontend URL, credentials allowed |
| Security headers | ✅ `strict-transport-security`, `x-frame-options` present |
| `/api-docs` in production | ✅ 404 — intentional (disabled unless `ENABLE_API_DOCS=true`) |
| `GET /api/v1/health` | 404 — expected; health lives at `/health`, not under `/api/v1` |

**Not verified live (needs your approval):** login, registration and every authenticated flow. These write to the production database (refresh tokens, users). The same flows are verified against the local test database (see §6).

**Open question for you:** whether the Neon database was ever seeded with the demo accounts (`admin@entreskillhub.com` and others, all with password `Password1`). The seed script no longer creates them in production, but if they were created before, the admin password is publicly guessable. Please check with `SELECT email, role FROM users;` in the Neon console. See BUG-A10.

## 6. Feature status

✅ Working and tested · 🟡 Backend only (no UI) · ⚠ Partial · ❌ Missing

| Area | Status | Notes |
|---|---|---|
| Register / login / logout / refresh rotation | ✅ | Role fixed to `USER`; reuse detection; hashed refresh tokens |
| Change password | 🟡 | `PATCH /auth/change-password` has no page |
| Route protection (frontend and backend) | ✅ | `useRequireAuth`; DB-checked `authenticate` + `requireRole` |
| Profile (skills, interests, level, hours, budget, location, bio) | ✅ | Edit pre-fills saved data |
| Recommendations | ✅ | Weighted, explainable; paged; handles users with no profile |
| Business ideas: search, category, difficulty, sort | ✅ | Debounced, race-safe |
| Ideas pagination | ⚠ | API paginates; UI shows page 1 only (20 items) |
| Bookmark / unbookmark | ✅ | Bookmarks list on dashboard |
| Roadmap start, step toggle, % progress, completion | ✅ | Per-user progress; edits no longer wipe progress |
| Roadmap authoring | 🟡 | Admin `PATCH /roadmaps/:id` exists, no UI |
| Resources: list, type filter | ✅ | Public sees only `APPROVED` |
| Resource completion | 🟡 | `POST /resources/:id/complete` has no UI button |
| Resource upload | 🟡 | Mentor/admin API only |
| Admin resource moderation | ⚠ | Only the pending queue is shown |
| Mentor directory, apply, admin approve/reject | ✅ | Approval grants `MENTOR`; rejection reverts it |
| Mentor dashboard: view and answer questions | ✅ | Sessions are fetched but not rendered |
| Ask a mentor a question | 🟡 | `POST /questions` has no UI |
| Mentorship sessions (request / schedule / status) | 🟡 | Full API, no UI |
| Notifications | 🟡 | Created by the backend, no UI to read them |
| Feedback and reports (submit) | 🟡 | API only; admin report queue works |
| Admin: dashboard, users, mentors, reports | ✅ | |
| Admin: ideas | ⚠ | Create and delete only; no skills, interests, roadmap, edit or publish toggle |
| Admin: audit log, feedback | 🟡 | API only |
| Email verification | ❌ | Needs an email provider (not configured) |
| File uploads (Cloudinary) | ❌ | Env vars declared in `.env.example`, no code |

## 7. Security review

| Area | State |
|---|---|
| Passwords | bcrypt, length-capped to bcrypt's 72-byte limit, constant-time unknown-email path |
| Tokens | Access 15 min, refresh 7 days with rotation, reuse detection, SHA-256 at rest, per-user revocation on deactivation |
| Authorization | Role and `isActive` read from the DB on every request; 20 endpoints × 4 identities tested in a role matrix |
| IDOR | Notification IDOR fixed; question/session ownership checks tested. Phase 5 re-reviews every mentorship operation. |
| Mass assignment | Zod schemas strip unknown keys; `role` removed from registration |
| Rate limiting | Failed-login limiter (10/15 min) and register limiter (20/h); `trust proxy` configured for Render |
| Headers / CORS | Helmet, CORS allow-list, 1 MB body cap, no `x-powered-by` — confirmed on the live API |
| Token storage in the browser | ⚠ JS-readable cookies, `Secure` on HTTPS. Moving to httpOnly cookies needs a backend session design (BUG-F3) |
| Dependencies | ❌ See §4 |
| Secrets | None in Git. `JWT_*` generated by Render. |

## 8. Infrastructure and documentation

| Item | Finding |
|---|---|
| `render.yaml` | Valid; `healthCheckPath: /health`; `CORS_ORIGIN` is `sync:false` (set manually, and it is set correctly live); build uses `npm install` rather than `npm ci` |
| `frontend/vercel.json` | Valid; invalid `@secret` env reference already removed. `NEXT_PUBLIC_API_URL` lives in the Vercel project settings. |
| `backend/Dockerfile` | Present; **no `.dockerignore`**; `prisma migrate deploy` is not part of the image start |
| `.github/workflows/ci.yml` | Backend (lint → migrate → seed → test) and frontend (lint → build). **Node 18 (EOL)**, no `npm audit`, no explicit `tsc` step |
| Lockfiles | `package-lock.json` present in `backend/` and `frontend/` |
| Docs | 10 `.docx` files and 2 diagrams, written before the fixes. Markdown docs now: this set plus `README.md` |

## 9. Prioritised issue list

Full detail (root cause, fix, test) is in [BUG_TRACKER.md](BUG_TRACKER.md).

| Priority | Issue | Phase |
|---|---|---|
| 1 | BUG-N1 Next.js critical advisory (`14.2.5` → `14.2.35`) | 1 |
| 2 | BUG-N2/N3 Axios and backend dependency advisories (non-breaking) | 1 |
| 3 | BUG-N5 CI on Node 18, no audit or typecheck step | 1 |
| 4 | BUG-A10 Confirm no demo accounts exist in Neon | 2 (needs your input) |
| 5 | BUG-F3 Browser token storage | 2 |
| 6 | BUG-B9 Rejected mentor cannot re-apply; B10 mentor sees all resource statuses; B7 session rules | 5 |
| 7 | BUG-F5…F8 Frontend gaps for existing API | 3–6 |
| 8 | BUG-N8 Ideas/admin lists lack a pager; N9 admin can click Deactivate on own row | 4 / 6 |
| 9 | BUG-N6/N7 Dockerfile and `render.yaml` hygiene | 9 |
| 10 | BUG-N10 Outdated `.docx` documentation | 9 |
