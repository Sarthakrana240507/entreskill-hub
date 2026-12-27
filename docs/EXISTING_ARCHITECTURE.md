# EntreSkill Hub — Existing Architecture

Describes the system as it is at commit `6e54f81` (2026-12-24), verified against the code. For problems found, see [PROJECT_AUDIT.md](PROJECT_AUDIT.md) and [BUG_TRACKER.md](BUG_TRACKER.md).

## 1. System overview

```
Browser ── HTTPS ──▶ Vercel: Next.js 16 (App Router, client-rendered pages)
   │                       https://frontend-ashen-tau-12.vercel.app
   │ Axios, JWT bearer header
   ▼
Render: Express API  /api/v1/*   ── Prisma ──▶ PostgreSQL (Neon)
        https://entreskill-hub-api-mqlt.onrender.com
```

- Three deployables: frontend (Vercel), API (Render web service), database (PostgreSQL).
- Both deploy automatically on each push to `main`. Render runs `prisma migrate deploy` during build.
- The browser talks to the API directly (cross-origin). CORS allows only the origins in `CORS_ORIGIN`.

## 2. Repository layout

```
EntreSkillHub/
├── backend/
│   ├── prisma/schema.prisma, migrations/        3 migrations
│   └── src/
│       ├── app.js, server.js                    app wiring; server connects to DB before listening
│       ├── config/                              env.js, logger.js (redacting), prisma.js, swagger.js
│       ├── routes/                              9 route files + index.js (mounted under /api/v1)
│       ├── controllers/                         8 controllers (auth, profile, idea, roadmap, resource, mentor, feedback/misc, admin)
│       ├── middleware/                          auth, rbac, validate, rateLimiter, errorHandler
│       ├── validators/                          Zod schemas (auth, idea/roadmap, misc, profile)
│       ├── utils/                               token, recommendation engine, asyncHandler, errors
│       ├── seed/seed.js                         catalogue + (opt-in) demo accounts
│       ├── docs/                                OpenAPI paths
│       └── __tests__/                           8 suites, 108 tests
├── frontend/
│   ├── app/                                     19 routes (see §5)
│   ├── components/{ui,layout,ideas}/            Button, ButtonLink, Card, Input/Select/Textarea, ProgressBar, Header, Footer, IdeaCard, RoadmapStepList
│   ├── context/AuthContext.tsx                  session state
│   └── lib/{api.ts, session.ts, types.ts, useRequireAuth.ts}
├── docs/                                        Markdown audit set + 10 legacy .docx
├── render.yaml                                  Render blueprint (API + DB)
└── .github/workflows/ci.yml                     lint, test, build
```

## 3. Backend

### Request pipeline (`app.js`)

`helmet` → CORS allow-list (credentials on) → `compression` → JSON body (1 MB cap) → `cookie-parser` → `morgan` (to Winston) → `/health`, `/health/ready` → `/api/v1` router → 404 handler → central error handler.
`trust proxy` is on (1 hop) in production. `/api-docs` is mounted only outside production or with `ENABLE_API_DOCS=true`.

### Response contract

- Success: `{ "success": true, "data": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "..." , "details"? } }`
- Status codes: 200/201 success; 401 unauthenticated; 403 wrong role; 404 missing or not visible; 409 conflict; 422 validation; 429 rate limited; 500 unexpected (no stack trace outside development).

### Authentication and authorization

| Piece | Behaviour |
|---|---|
| Passwords | `bcrypt` hashes |
| Access token | JWT, 15 min (`JWT_ACCESS_EXPIRY`), sent as `Authorization: Bearer` |
| Refresh token | JWT with unique `jti`, 7 days; **only its SHA-256 is stored** (`refresh_tokens`); rotated on each refresh; reuse of a rotated token revokes the user's whole session family |
| `authenticate` | Verifies the JWT, then loads `role` and `isActive` from the DB on every request (forged claims, deleted and deactivated users are rejected immediately) |
| `attachUserIfPresent` | Same, but optional, for public routes with role-aware output |
| `requireRole(...)` | Checks the DB-loaded role against `USER` / `MENTOR` / `ADMIN` |
| Rate limits | Global 600 per 15 min; failed logins 10 per 15 min; registrations 20 per hour (all env-configurable) |
| Role changes | Mentor approval sets `MENTOR`; rejection sets `USER`; `ADMIN` is never altered. Registration always creates `USER`. |

### API surface (53 handlers under `/api/v1`)

| Prefix | Handlers | Access |
|---|---|---|
| `/auth` | register, login, refresh, logout, me, change-password | public / authenticated |
| `/profile` | skills, interests (public); `me` GET and PUT | authenticated for `me` |
| `/ideas` | list, get, create, update, delete, bookmark toggle, my bookmarks, `POST /:ideaId/roadmap` (create roadmap) | list/get public (role-aware); write = ADMIN |
| `/roadmaps` | get, update (ADMIN), start, my progress, step progress | authenticated |
| `/resources` | list, my uploads, create, review, delete, complete | list public (APPROVED only); create = MENTOR/ADMIN; review = ADMIN |
| `/mentors` | list, get, apply, pending applications, review, my mentees | list public; review = ADMIN; mentees = MENTOR |
| `/questions` | ask, mine, answer | authenticated; answer = target mentor |
| `/sessions` | request, mine, update | authenticated; update = mentor of the session |
| `/feedback`, `/reports`, `/notifications` | submit; submit; mine + mark read | authenticated; read is scoped to the owner |
| `/admin` | dashboard, users, user status, pending resources, reports, report review, audit logs, feedback | ADMIN |
| `/health`, `/health/ready` | liveness; readiness (DB ping) | public, outside `/api/v1` |

### Recommendation engine (`utils`)

A weighted score per published idea: skill match 60 %, interest match 25 %, feasibility 15 % (hours, budget, experience). It returns the per-component breakdown ("why recommended"). Users with no profile receive an unscored list rather than fake scores. Covered by `recommendationEngine.test.js`.

### Configuration (`config/env.js`)

Required: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`. Optional: `PORT` (5000), `CORS_ORIGIN`, `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY`, `TRUST_PROXY`, rate-limit variables, `ENABLE_API_DOCS`, seed variables (`ALLOW_DEMO_SEED`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`). Real values live only in git-ignored `.env` files and the hosting dashboards.

## 4. Database (Prisma / PostgreSQL)

25 models, 8 enums, 3 migrations (`init`, `add_lookup_indexes`, `hash_refresh_tokens`).

| Domain | Models |
|---|---|
| Identity | `User` (role, isActive, isEmailVerified), `RefreshToken` |
| Profiling | `SkillProfile`, `Skill`, `Interest`, `UserSkill` (with proficiency), `UserInterest` |
| Ideas | `BusinessIdea`, `IdeaSkill`, `IdeaInterest`, `Bookmark` |
| Roadmaps | `Roadmap`, `RoadmapStep`, `UserRoadmap`, `UserStepProgress` |
| Resources | `Resource` (status `PENDING/APPROVED/REJECTED`), `ResourceProgress` |
| Mentorship | `MentorProfile` (status), `MentorExpertise`, `Question`, `MentorshipSession` |
| Platform | `Feedback`, `Report`, `Notification`, `AuditLog` |

Enums: `Role`, `Difficulty`, `ResourceType`, `RoadmapStatus`, `MentorStatus`, `ContentStatus`, `SessionStatus`, `ReportStatus`.

Rules in force: migrations are additive and version-controlled; `init` is never edited; no destructive migration runs against production without approval and a backup.

## 5. Frontend

### Routes (19)

| Route | Access | Purpose |
|---|---|---|
| `/` | public | Landing |
| `/login`, `/register` | public | Auth (register never sends a role) |
| `/ideas`, `/ideas/[id]` | public | Search, filter, details, bookmark |
| `/resources` | public | Approved resources with type filter |
| `/mentors` | public | Mentor directory |
| `/mentors/apply` | authenticated | Mentor application |
| `/mentors/dashboard` | MENTOR | Mentees, questions, answering |
| `/dashboard` | authenticated | Learner dashboard: progress, bookmarks |
| `/profile/setup` | authenticated | Skills, interests, availability, budget, bio |
| `/roadmaps/[roadmapId]` | authenticated | Ordered steps, toggling, % progress |
| `/admin` | ADMIN | Overview counters |
| `/admin/users`, `/mentors`, `/resources`, `/ideas`, `/reports` | ADMIN | Management |
| `not-found`, `error` | all | Custom boundaries |

### Session handling

- `lib/session.ts` owns the cookies (`Secure` on HTTPS).
- `lib/api.ts`: a request interceptor renews an expired access token first; a response interceptor retries once after a 401 using a **single shared refresh promise**. If refresh fails, all waiting requests reject, cookies clear and `AuthContext` signs the user out.
- `AuthContext` restores the session on load when either cookie exists.
- `useRequireAuth(role?)` returns `user` only when authorized, so protected UI never flashes before a redirect.
- Known limitation: tokens are JS-readable cookies (BUG-F3).

### Design system (preserved)

Defined in `frontend/tailwind.config.ts` and `frontend/app/globals.css`; **not to be redesigned**.

| Token | Value |
|---|---|
| Paper / cream background | `#FAF6ED`, with `paper-line` `#E8DFC8` ledger lines |
| Ink (indigo text) | `#1B2A4A`, `ink-soft` `#3D4A66` |
| Marigold (accent) | `#D9762B` (dark `#B85F1E`, light `#F0A35C`) |
| Workshop green | `#3F6B4F` |
| Clay (danger) | `#C44536` |
| Fonts | Fraunces (display), Inter (body), JetBrains Mono |
| Shadows / radius | `card`, `card-hover`, `stamp`; `rounded-card` 10 px |

Shared components: `Button` / `ButtonLink`, `Card`, `Input` / `Select` / `Textarea` (auto-generated ids tie labels to controls), `ProgressBar`, `StampBadge`, `Header`, `Footer`, `IdeaCard`, `RoadmapStepList`. New UI must reuse these.

## 6. Deployment and CI

| Item | Detail |
|---|---|
| Frontend | Vercel project `frontend`, Git-connected, production branch `main`, root directory `frontend`. `NEXT_PUBLIC_API_URL` set in Vercel settings. |
| Backend | Render web service from `render.yaml` (root `backend`); build `npm install && prisma generate && prisma migrate deploy`; start `npm start`; health check `/health`; `JWT_*` generated by Render; `CORS_ORIGIN` set manually |
| Database | PostgreSQL (Neon) holding live data. **Never written to without your approval.** |
| CI | GitHub Actions on push and PR to `main`/`develop`: backend (Postgres 15 service → lint → migrate → seed → tests with coverage → report-only `npm audit`), frontend (lint → component tests → build → type check → report-only `npm audit`). Node 20 |
| Tests | Backend only (108). `jest.setup.js` refuses to run against any non-local or non-"test" database. There are no frontend unit tests yet (roadmap Phase 8). |

## 7. Data flow example — mentor approval

1. User submits `POST /mentors/apply` → `MentorProfile` created as `PENDING`; role stays `USER`.
2. Admin sees it at `/admin/mentors` (`GET /mentors/applications/pending`).
3. Admin approves via `PATCH /mentors/:id/review` → one transaction updates the profile status, sets `User.role = MENTOR`, writes an `AuditLog` row and creates a `Notification`.
4. The mentor's next request reads the new role from the DB, so `/mentors/dashboard` opens immediately.
