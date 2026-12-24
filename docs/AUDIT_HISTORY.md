# EntreSkill Hub — Audit History (earlier session log: original audit + fix phases)

> Superseded as the current-state audit by [PROJECT_AUDIT.md](PROJECT_AUDIT.md). Issue IDs below (A1…D1, F1…F12, P1…P7) are kept stable and are tracked in [BUG_TRACKER.md](BUG_TRACKER.md). Its "Phase 1–4" labels are the earlier session numbering, not the Phase 0–9 plan in [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

- **Audit date:** 2026-12-22
- **Scope:** entire repository (`backend/`, `frontend/`, `docs/`, `.github/workflows/`, `render.yaml`, `frontend/vercel.json`)
- **Method:** static review of every backend route/controller/middleware/validator, the Prisma schema and migration, all frontend pages/components/lib, and CI/deploy config; plus baseline commands run on a local machine (results below).
- **Rule followed:** audit only. **No application code was changed in Phase 0.** Fixes are scheduled in Phases 1–8.

---

## 1. Executive summary

The project is a coherent, reasonably well-structured full-stack app (Next.js 14 App Router + Express + Prisma/PostgreSQL). It builds, type-checks and lints cleanly, and 27 of 28 backend tests pass. However it is **not yet production-ready**:

- **1 failing backend test** exposes a real auth bug (login can return `409`).
- **Authorization flaws:** anyone can self-register as `MENTOR` (bypassing admin approval); any logged-in user can read/modify any notification (IDOR); unpublished ideas are publicly readable.
- **Mentor workflow is broken end-to-end:** approving a mentor never grants the `MENTOR` role, so approved mentors cannot reach their dashboard.
- **Session persistence bug:** users are silently logged out on page reload 15 minutes after login.
- **Dependency vulnerabilities:** 17 backend and 7 frontend advisories (incl. critical in Next.js).
- **Deployment config is likely to fail** on Render/Docker (Prisma CLI is a devDependency but is needed at install time).
- **Test isolation hazard:** `npm test` locally reads `backend/.env`, which points at a **remote Neon database**.
- Large parts of the backend API have **no frontend UI** (questions, sessions, notifications, feedback, reports, resource completion, bookmarks list management, roadmap authoring).

---

## 2. Existing project status

| Area | Status |
|---|---|
| Git | Branch `main`, tracks `origin/main` (`github.com/Sarthakrana240507/entreskill-hub`), 3 commits, working tree clean at start. |
| Backend | Mounts 53 route handlers; Prisma schema valid; 1 migration. |
| Frontend | 19 routes build successfully. |
| Secrets in Git | **None found** (checked history for `.env`, and tracked files for connection strings/keys). `.env`, `.env.local`, `.vercel`, `.next` are git-ignored. |

### Baseline results (actually executed)

| Check | Command | Result |
|---|---|---|
| Prisma schema validation | `npx prisma validate` | ✅ valid |
| Prisma client generation | `npx prisma generate` | ✅ ok (Prisma notes a newer major exists) |
| Migration apply (local test DB) | `npx prisma migrate deploy` | ✅ `20260622044155_init` applied |
| Backend lint | `npm run lint` | ✅ 0 errors, **12 warnings** (unused vars) |
| Backend tests | `npm test` (local DB `entreskill_hub_test`) | ❌ **27 pass, 1 fail** (5 suites: 4 pass, 1 fail) |
| Frontend typecheck | `npx tsc --noEmit` | ✅ clean |
| Frontend lint | `npm run lint` | ✅ 0 errors, **1 warning** (`admin/users/page.tsx:39` missing hook dep) |
| Frontend build | `npm run build` | ✅ 19/19 pages generated |
| Backend dependency audit | `npm audit --omit=dev` | ❌ **17 vulns** (3 critical, 7 high, 7 moderate) |
| Frontend dependency audit | `npm audit --omit=dev` | ❌ **7 vulns** (1 critical, 6 high) |

> **Test-safety note:** `backend/.env` points `DATABASE_URL` at a remote Neon database. To avoid writing test data to it, all backend checks above were run against a throwaway **local** database (`entreskill_hub_test`) by overriding `DATABASE_URL` in the shell. The Neon database was never contacted.

---

## 3. Findings

Severity: **Critical** (security/data-loss or app unusable) · **High** (feature broken / significant risk) · **Medium** · **Low**.
Phase = where it will be fixed.

### 3.1 Authentication & authorization (Phase 2 unless noted)

| ID | Sev | Issue | Files | Fix |
|---|---|---|---|---|
| A1 | **High** | **Login/register can fail with 409.** Refresh tokens are JWTs with no unique `jti`; two tokens for the same user signed in the same second are byte-identical and violate `refresh_tokens.token @unique`. This is the failing test (`auth.integration.test.js:64`) and a CI-flakiness source. `generateTokenId()` exists but is unused. | `utils/token.js`, `controllers/authController.js:19-31` | Add `jti: generateTokenId()` to refresh payload (Phase 1). |
| A2 | **Critical** | **Role self-escalation.** `registerSchema` allows `role: 'MENTOR'`. Registering as MENTOR instantly passes `requireRole('MENTOR')` (upload resources, mentor dashboard) with **no admin approval**, contradicting the controller's own comment. | `validators/authValidators.js:12`, `controllers/authController.js:38-50`, `frontend/app/register/page.tsx` | Register always creates `USER`; role becomes `MENTOR` only on admin approval. |
| A3 | **High** | **Approved mentors never get the MENTOR role.** `reviewMentorApplication` updates `MentorProfile.status` only. Approved mentors stay `USER`, so `GET /mentors/me/mentees` (MENTOR-only) and the frontend `/mentors/dashboard` (MENTOR-only) are unreachable for legitimately approved mentors. Rejection/suspension also never demotes. | `controllers/mentorController.js:85-113`, `routes/mentorRoutes.js:16` | On approve set `user.role='MENTOR'` (transaction); on reject/suspend revert to `USER`; revoke refresh tokens so new role takes effect. |
| A4 | **High** | **Notification IDOR.** `PATCH /notifications/:id/read` has no ownership check — any authenticated user can mark/read any user's notification (response returns title/body). | `controllers/feedbackController.js:35-41` | Scope update to `userId = req.user.id`; 404 otherwise. |
| A5 | **Medium** | Access tokens are trusted without a DB check: a deactivated user or one whose role changed keeps old privileges until the 15-min token expires. | `middleware/auth.js` | Short-circuit with `isActive`/role lookup for sensitive routes, or revoke on deactivation. |
| A6 | **Medium** | Refresh-token expiry is hard-coded to 7 days in DB (`setDate(+7)`) while JWT expiry comes from `JWT_REFRESH_EXPIRY`; the `config` import is unused. No refresh-token reuse detection; expired/revoked rows never purged. | `controllers/authController.js:19-31,10` | Derive `expiresAt` from the signed JWT `exp`; add reuse detection + cleanup. |
| A7 | **Medium** | `express-rate-limit` is used without `app.set('trust proxy', …)`. Behind Render's proxy every client shares one IP (or the library errors on `X-Forwarded-For`), so limiting is wrong. Confirmed: no `trust proxy` anywhere. | `app.js` | Set `trust proxy` in production. |
| A8 | **Medium** | Rate-limit config is permissive/blunt: `authLimiter` is 20 req/15 min per IP for *all* auth routes incl. `/me` and `/refresh`, which the SPA calls routinely; likely to lock out real users while not distinguishing failed logins. | `middleware/rateLimiter.js` | Limit login/register specifically; skip successful requests. |
| A9 | **Medium** | `isEmailVerified` exists in the schema but there is no verification flow (no email service configured). | schema, `authController.js` | Documented as a known limitation unless an email provider is supplied (needs your credentials). |
| A10 | **Low** | Seed script creates `admin@entreskillhub.com` / `mentor@…` / `user@…` all with password **`Password1`**. If the seed has been run against a production DB, those are publicly-guessable admin credentials. `npm run db:setup` runs the seed unconditionally. | `seed/seed.js:35-52`, root `package.json` | Refuse to seed demo accounts when `NODE_ENV=production` unless explicit flag; admin password from env. **Action for you:** confirm whether the Neon DB was seeded. |
| A11 | **Low** | `GET /api-docs` and `/api-docs.json` are public in production. | `app.js:41-42` | Optionally gate in production. |
| A12 | **Low** | No endpoint to update account basics (name/avatar); no "my notifications" mark-all or delete-account. "Account management" is thus incomplete. | `authRoutes.js` | Phase 5. |

### 3.2 Backend API correctness (Phase 1 unless noted)

| ID | Sev | Issue | Files |
|---|---|---|---|
| B1 | **High** | `recommended` query param uses `z.coerce.boolean()`; **`?recommended=false` is parsed as `true`** (verified: `'false' → true`). | `validators/ideaValidators.js:9` |
| B2 | **High** | `GET /ideas/:id` ignores `isPublished`; draft/unpublished ideas (and their roadmap/resources) are readable by anyone with the id. `getRoadmap` likewise exposes the idea. | `ideaController.js:64-86`, `roadmapController.js:54-61` |
| B3 | **High** | `PATCH /roadmaps/:id` deletes **all** steps then recreates them. Because `UserStepProgress` cascades on step delete, **every user's progress on that roadmap is wiped**, and users who already started get no progress rows for the new steps (later `updateStepProgress` → P2025 404). | `roadmapController.js:33-49` |
| B4 | **Medium** | Admin list endpoints (`/admin/users`, `/admin/reports`, `/mentors`) have no query validation: `limit` is unbounded, `role`/`status` pass raw into Prisma (invalid enum → 500 instead of 422). | `adminRoutes.js`, `mentorRoutes.js`, `adminController.js`, `mentorController.js` |
| B5 | **Medium** | Pagination inconsistent: recommendations always return `page:1` with no real paging; `/mentors` and `/admin/*` return no `totalPages`. | `ideaController.js:22-28` |
| B6 | **Medium** | `updateStepProgress`: divides by `allSteps.length` (NaN if 0) and doesn't verify the step belongs to the roadmap (relies on P2025). | `roadmapController.js:108-111` |
| B7 | **Medium** | Sessions: only the mentor can update a session; the requesting user cannot cancel. No status-transition rules, `scheduledAt` can be in the past; questions can target non-approved mentors. | `mentorController.js:154-229` |
| B8 | **Medium** | `markResourceComplete` doesn't check the resource exists/is APPROVED (unknown id → FK error 400; pending content can be "completed"). | `resourceController.js:78-88` |
| B9 | **Medium** | Rejected mentor applicants can never re-apply (`409` forever); no way to suspend (`SUSPENDED` enum unused). | `mentorController.js:10-12` |
| B10 | **Medium** | Any MENTOR can list **all** resources by any status (including others' REJECTED/PENDING). | `resourceController.js:12-16` |
| B11 | **Low** | `PATCH /resources/:id/review` has no validation schema: `status` is read straight from the body, so a missing/invalid value reaches Prisma (and could set `PENDING`). | `resourceRoutes.js:14` |
| B12 | **Low** | Winston logs raw Prisma error objects (including query text and parameters) via the test log above; no redaction of sensitive fields. Error responses are otherwise consistent (`{success,error:{code,message}}`) ✅. | `config/logger.js`, `errorHandler.js` |
| B13 | **Low** | Swagger `paths.yaml` documents 35 paths for 53 route handlers; several real routes appear undocumented (e.g. change-password, bookmarks, pending queues, audit logs, feedback, `questions/mine`, `sessions/mine`, notification read, resource uploads). Exact gap to be computed in Phase 1. | `docs/paths.yaml` |
| B14 | **Low** | 12 ESLint unused-variable warnings. | see §2 |
| B15 | **Low** | `server.js` swallows `unhandledRejection` (logs only) and has no startup DB connectivity check. | `server.js` |

### 3.3 Database (Phase 1)

| ID | Sev | Issue |
|---|---|---|
| D1 | **Medium** | `RefreshToken.token` stores the full JWT (long, and a credential at rest). Should store a hash or `jti`. |
| D2 | **Low** | Missing indexes for common filters: `Resource(uploadedById)`, `Question(answeredAt)`, `Notification` ok, `Report(targetType,targetId)`. |
| D3 | **Low** | `Resource.uploadedById`, `BusinessIdea.createdById`, `AuditLog.targetId` are plain strings with no FK; orphans possible when users are deleted. |
| D4 | **Low** | `SkillProfile.budgetRange` is a free `String` validated only in Zod; should be an enum. |
| D5 | **Info** | Only one migration (`init`); schema and migration are in sync (validate + deploy succeeded). Any schema change in later phases needs a new migration (never edit `init`). |

### 3.4 Frontend (Phases 3–4, 5, 6)

| ID | Sev | Issue | Files |
|---|---|---|---|
| F1 | **High** | **Silent logout after 15 min.** `accessToken` cookie expires after ~15 min (browser deletes it). On reload `refreshUser()` sees no access cookie, **never tries the 7-day refresh token**, and shows the user as logged out. `/auth/me` is also excluded from the 401→refresh interceptor (`url.includes('/auth/')`). | `context/AuthContext.tsx:35-51`, `lib/api.ts:27` |
| F2 | **Medium** | Refresh interceptor: if the refresh fails, queued requests (`pendingQueue`) never resolve/reject → hung promises/spinners. | `lib/api.ts:28-57` |
| F3 | **Medium** | Tokens (including the 7-day refresh token) live in JS-readable cookies without `Secure`; XSS exposes long-lived credentials. | `AuthContext.tsx:20-23`, `api.ts` |
| F4 | **High** | **Mentor path broken** (see A2/A3): register-as-mentor flow and `/mentors/dashboard` depend on role semantics that the backend doesn't implement. Dashboard also fetches `sessions` but never renders or lets mentors act on them. | `app/mentors/dashboard/page.tsx` |
| F5 | **Medium** | Admin Ideas page creates ideas with **`skillIds: []`, `interestIds: []` and no roadmap**, so admin-created ideas can't be matched by the recommender and can't be "started". It lists via the public endpoint, so **unpublished ideas are invisible** and unmanageable; no edit/publish toggle. | `app/admin/ideas/page.tsx:32,51` |
| F6 | **Medium** | Mentor rejection uses a hard-coded reason string (`"Does not meet current criteria"`); no input for a real reason. | `app/admin/mentors/page.tsx:34` |
| F7 | **Medium** | Admin Resources page only shows **pending** items; admin cannot create resources or see approved/rejected ones. Mentors have no UI to upload resources. Learners cannot mark resources complete (backend `/resources/:id/complete` unused). | `app/admin/resources/page.tsx`, `app/resources/page.tsx` |
| F8 | **Medium** | No UI at all for: asking mentors questions, requesting sessions, notifications, feedback, filing reports, bookmarks management, change password, account/profile (name) edit, roadmap authoring. These exist in the API/schema. | — |
| F9 | **Low** | `useEffect` missing dependency warning; 3 uses of `any`. | `app/admin/users/page.tsx:39` |
| F10 | **Low** | `API_BASE_URL` fallback is `localhost:5000` while the local `.env` uses `5001`; READMEs say 5000. Works only because `.env.local` overrides. | `lib/api.ts:4`, READMEs |
| F11 | **Low** | `images.remotePatterns` allows **any** https host (`**`) — broader than needed. | `next.config.js` |
| F12 | **Low** | No `error.tsx` / `not-found.tsx` / `loading.tsx` boundaries; `<html>` has no skip-link/aria landmarks audit yet (Phase 6). | `app/` |

### 3.5 Dependencies / security advisories (Phase 8, with security fixes earlier where trivial)

- **Frontend:** `next@14.2.5` (pinned) has multiple advisories (RCE on image optimizer, DoS, response injection); `npm audit` indicates patch `14.2.35` within 14.x. `postcss` (nested in next), `source-map-js`, `zod` (<4.6.6 — memory exhaustion on large collections; major bump).
- **Backend:** `tar` (via `bcrypt → @mapbox/node-pre-gyp`; 13 advisories — build-time only, but flagged critical), `uuid` (<11.1.1), `zod`. `multer@1.x` and `uuid` are declared but **not referenced anywhere in `backend/src`** (verified by grep; multer 1.x is deprecated) → remove. Cloudinary env vars are declared in `.env.example` but there is no storage code.
- **Unused deps (candidate removals):** backend `multer`, `uuid`; frontend `zod` (not imported anywhere in `frontend/`).
- **Strategy:** apply non-breaking `npm audit fix` and the Next patch bump; **do not** blindly `--force` major upgrades (Zod 4 is a breaking API change). Document residual risk.
- Prisma 5.x → a newer major is available; staying on 5.x is acceptable (not insecure), recorded as a known item.

### 3.6 Deployment / CI (Phase 8)

| ID | Sev | Issue |
|---|---|---|
| P1 | **High (to verify)** | `prisma` (CLI) is in **devDependencies** but `package.json` has `"postinstall": "prisma generate"`. Render's `npm install` with `NODE_ENV=production` and the Dockerfile's `npm ci --omit=dev` skip devDependencies, so `postinstall` will fail with *prisma: not found*. Fix: move `prisma` to `dependencies`. |
| P2 | **Medium** | `Dockerfile`: no `.dockerignore` (would copy `node_modules`/`.env` into the build context/image); runtime stage runs `npm ci --omit=dev` (see P1) then copies only `.prisma` from builder; no `prisma migrate deploy` step. |
| P3 | **Medium** | `frontend/vercel.json` sets `"env": {"NEXT_PUBLIC_API_URL": "@entreskill_api_url"}` — the `@secret` reference syntax is deprecated and fails the deploy unless a Vercel secret with that exact name exists. Env should be set in the Vercel dashboard. |
| P4 | **Medium** | CI runs on Node 18 (EOL); local is Node 26. CI has no explicit TypeScript check step (build covers it), no `npm audit`, and sets no `PORT`/`CORS_ORIGIN`. The failing auth test (A1) would make CI red intermittently. |
| P5 | **Medium** | `render.yaml`: free-plan DB and service, `CORS_ORIGIN` has `sync:false` (must be set manually — documented), no `JWT` expiry vars, no `trust proxy`, build uses `npm install` rather than `npm ci`. |
| P6 | **Low** | `render.yaml` runs `prisma migrate deploy` in the build command (works, but runs before the new code is live; acceptable). |
| P7 | **Medium** | **Test isolation:** `jest.config.js` loads `dotenv/config`, so a developer running `npm test` with the current `backend/.env` runs integration tests (create/delete users) **against the remote Neon DB**. Tests also silently `describe.skip` when `DATABASE_URL` is unset, hiding missing infra. Add a required `TEST_DATABASE_URL` and a guard that refuses to run tests against non-local/non-test DBs. |

### 3.7 Documentation

- Existing docs are `.docx` files (PRD, SRS, API, Admin/Mentor/User/Deployment guides, Test report) plus two PNG diagrams. They predate the fixes and cannot be diffed in Git. READMEs mention port 5000 but the working local config uses 5001. `docs/TESTING.md` is referenced by a test header but **does not exist**.
- Phase 9 will add Markdown docs (`DEVELOPMENT_GUIDE`, `TESTING_REPORT`, `DEPLOYMENT_GUIDE`, `CHANGELOG`) and update the READMEs; the `.docx` files are kept (not deleted).

---

## 4. Missing / incomplete functionality (vs. the platform brief)

| Module | State |
|---|---|
| User management | Register/login/profile-setup work. Missing: account edit (name), change-password UI, email verification. |
| Recommendations | Engine is explainable and tested ✅. Filters fixed in prior commit. Bugs B1/B5. Admin-created ideas lack skills (F5) so can't be scored. |
| Roadmaps | Start/progress/percent work. Roadmap authoring has no UI; update wipes progress (B3). |
| Resources | Public listing works. No completion, upload, admin create/manage UI. |
| Mentors | Apply/approve/list work at API level; role change missing (A3); no ask-question/session UI; sessions not shown on dashboard. |
| Admin | Dashboard, users, mentors, resources(pending), reports, ideas(basic). Missing: audit-log & feedback views, idea edit/publish, resource management, suspend mentor. |

Per the project rules, Phase 5 completes **existing** schema-backed features only — no invented feature set.

---

## 5. Phase-wise execution plan

| Phase | Scope (from this audit) |
|---|---|
| **1 Backend stabilization** | A1 (jti), B1, B2, B3, B4–B6, B8, B11, B15, D1–D4 (new migration), P7 (test DB guard), A7 (`trust proxy`), lint warnings B14, prisma→dependencies (P1), health/startup DB check; make all tests pass against local test DB. |
| **2 Auth & security** | A2, A3, A4, A5, A6, A8, A10, A11; role-matrix tests (USER/MENTOR/ADMIN); helmet/CORS review; log redaction. |
| **3 Frontend repair** | F1, F2, F3 (storage hardening within current architecture), F9, F12 (error/not-found/loading boundaries), register flow per A2, tsc/lint/build clean. |
| **4 Integration** | Verify every call in §6 against live backend + local test DB with real workflows (register→profile→recommendations→bookmark→roadmap→progress→mentor apply→admin approve→mentor dashboard). |
| **5 Feature completion** | F4–F8, B7, B9, B10, A12: mentor dashboard sessions, ask-question/session request UI, resource completion/upload/admin management, notifications, feedback/report, admin ideas (skills/interests/publish/edit/roadmap), reject reason, mentor suspend, change password. |
| **6 UI/UX** | Design consistency, empty/loading/error states, mobile, accessibility (focus, labels, contrast). |
| **7 QA** | Expand Jest/Supertest (authz matrix, validation, IDOR, roadmap update), frontend route checks, console-error sweep, full role journeys. |
| **8 Deployment/CI** | P1–P6, §3.5 dependency upgrades, Dockerfile/.dockerignore, vercel.json, CI (Node 20, audit, typecheck), CORS for deployed origin, migration docs. **No deploy performed without your approval.** |
| **9 Docs & final** | README + 4 new docs, final verification, completion report. |

---

## 5a. Phase 1 status — Backend stabilization (completed)

| Finding | Status | What was done |
|---|---|---|
| A1 refresh-token 409 | ✅ Fixed | Refresh tokens now carry a unique `jti`; failing test now passes; concurrent-login regression test added. |
| A7 `trust proxy` | ✅ Fixed | `TRUST_PROXY` config (defaults to 1 hop in production, off otherwise). |
| B1 `recommended=false` | ✅ Fixed | Strict query-boolean parser; invalid values → 422. |
| B2 unpublished ideas | ✅ Fixed | Ideas/roadmaps/bookmark/start are admin-only while unpublished (404 otherwise). |
| B3 roadmap edit wiped progress | ✅ Fixed | Steps reconciled by `id` in one transaction; progress preserved, new steps backfilled for existing learners, % recalculated; duplicate orders / foreign ids rejected. |
| B4 unvalidated admin/mentor queries | ✅ Fixed | Zod query schemas (bounded `limit`, enum `role`/`status`, uuid `skillId`) → 422. |
| B5 pagination | ✅ Fixed | Personalized results are really paged; admin users and mentors return `total`/`totalPages`. |
| B6 step progress guards | ✅ Fixed | Step must belong to the learner's roadmap; zero-step roadmaps can't produce `NaN`; updates are transactional. |
| B8 resource completion | ✅ Fixed | Unknown/non-approved resource → 404. |
| B11 resource review validation | ✅ Fixed | `status` must be `APPROVED`/`REJECTED`. |
| B14 lint warnings | ✅ Fixed | 12 → 0 (real unused code removed; `ignoreRestSiblings` for the omit-field idiom). |
| B15 startup | ✅ Fixed | Server connects to the DB before listening and exits(1) with a clear error if it can't; `GET /health/ready` added. |
| D2 indexes | ✅ Fixed | New additive migration `add_lookup_indexes` (`resources.uploadedById`, `reports(targetType,targetId)`). |
| P1 Prisma CLI in devDependencies | ✅ Fixed | `prisma` moved to `dependencies`; unused `multer` and `uuid` removed. |
| P7 test isolation | ✅ Fixed | `jest.setup.js` refuses non-local / non-"test" databases; `.env.test` (git-ignored); silent skip removed. Guard verified against a Neon-style URL, a non-test name, and a remote shell `DATABASE_URL`. |
| B7, B9, B10, A12 | ⏭ Phase 5 | Feature-completion work. |
| A2–A6, A8, A10, A11, D1 | ⏭ Phase 2 | Authentication & security. |
| B12, B13 | ⏭ Phase 2 / 9 | Log redaction / OpenAPI gap. |
| D3, D4 | ⏭ Deferred | Low severity; D4 needs a data migration of an existing column — revisit in Phase 5. |

Verification (local test DB): lint 0 warnings · 48/48 tests pass (28 pre-existing + 20 new; 16 of the new ones fail on the pre-fix code) · `prisma validate` ✅ · `migrate status` up to date · production-mode boot: `/health` 200, `/health/ready` 200, graceful SIGTERM exit 0 · boot against an unreachable DB exits 1 with a clear message.

---

## 5b. Phase 2 status — Authentication & security (completed)

| Finding | Status | What was done |
|---|---|---|
| A2 role self-escalation | ✅ Fixed | `role` removed from the register schema and controller; accounts are always `USER` (a client-sent `role` is ignored). |
| A3 mentor approval never granted role | ✅ Fixed | Approve → `MENTOR`; reject → `USER`; `ADMIN` never altered; approval, role change, audit log and notification are one transaction. |
| A4 notification IDOR | ✅ Fixed | Update is scoped to `userId`; foreign/missing id → 404 with no data leaked. |
| A5 stale privileges | ✅ Fixed | `authenticate`/`attachUserIfPresent` read `role` + `isActive` from the DB on every request; forged role claims, deleted and deactivated users are rejected immediately; real DB failures surface as 500, not a fake 401. Deactivation also revokes refresh tokens; admins can't deactivate themselves. |
| A6 refresh lifecycle | ✅ Fixed | Expiry taken from the signed JWT (`exp`); reuse of a rotated token revokes the user's whole session family; concurrent-replay-safe rotation; expired rows purged at login. |
| D1 raw refresh tokens in DB | ✅ Fixed | Migration `hash_refresh_tokens` stores SHA-256 only; existing rows converted in place (verified on a legacy row) so live sessions survive. |
| A8 rate limiting | ✅ Fixed | Blanket `/auth` limiter replaced: login limits **failed** attempts only (10/15 min), register 20/h; both env-configurable. |
| A10 shared-password seed accounts | ✅ Fixed | Production seed loads the catalog only; demo accounts require explicit `ALLOW_DEMO_SEED=true`; real admin via `SEED_ADMIN_EMAIL/PASSWORD` (≥12 chars). Verified on a scratch DB. **You still need to check the Neon DB (see §7).** |
| A11 public API docs | ✅ Fixed | `/api-docs` is off in production unless `ENABLE_API_DOCS=true`. |
| B12 log leakage | ✅ Fixed | Logger redacts JWTs, bcrypt hashes, `Bearer` values and password/token fields; stack traces are returned only when `NODE_ENV=development`. |
| Login hardening (new) | ✅ Added | Constant-time comparison for unknown emails; deactivated status is revealed only after a correct password; password length caps (bcrypt 72-byte limit); change-password must differ from the old one. |
| A9 email verification | ⏭ Documented limitation | Needs an email provider/credentials from you. |
| CORS / headers | ✅ Verified | Helmet headers (nosniff, frame, HSTS), no `x-powered-by`, CORS allow-list with credentials, 1 MB body cap, malformed JSON → clean 4xx. |

Verification: lint clean · 107/107 tests (48 prior + 59 new, incl. a 20-endpoint × 4-identity role matrix) · mutation checks: re-introducing the A2, A4, A5 and A6 holes each turns the new tests red · migration applied to a DB containing a legacy token row and converted it to the correct SHA-256 · `prisma migrate diff` shows no drift.

---

## 5c. Phase 3 status — Frontend repair (completed)

Verified in a **real headless Chrome** against a production build (`next build` + `next start`) talking to the real API and the local test DB: 50/50 browser checks pass, with no console/page errors beyond the intentional 404 page.

| Finding | Status | What was done |
|---|---|---|
| F1 silent logout after 15 min | ✅ Fixed | `AuthContext` now attempts a session restore whenever *either* cookie exists; `/auth/me` is no longer excluded from token refresh; the request interceptor renews an expired access cookie before sending. Browser-verified: deleting the access cookie and reloading keeps the user signed in. |
| F2 hung request queue | ✅ Fixed | Single shared refresh promise: concurrent 401s trigger exactly one `/auth/refresh` (browser-verified), and a failed refresh rejects every waiter, clears cookies and signals `AuthContext` (no hard reload, no hung spinners). |
| F3 token storage | ⚠ Partly | Cookies now get `Secure` on HTTPS and an explicit path; centralised in `lib/session.ts`. Tokens remain JS-readable cookies — moving to httpOnly cookies needs a backend cookie-based session design and is recorded as a known limitation / future hardening (Phase 9). |
| F4 role semantics | ✅ Fixed | Register page no longer sends `role` ("I want to mentor" = sign up, then apply); mentors keep access to `/dashboard` and get a "My learning" link. |
| F9 hook warning, `any` | ✅ Fixed | Admin users search is a race-free debounced effect; dashboard bookmarks typed. |
| F10/F11 | ✅ / ⏭ | Unused permissive `images.remotePatterns` removed, `Permissions-Policy` header added. Port default docs → Phase 9. |
| F12 error boundaries | ✅ Fixed | Added `app/error.tsx`, `app/not-found.tsx`, and a favicon (`app/icon.svg`, fixes a console 404 on every page). |
| Roadmap list emptied after toggling a step | ✅ Fixed (root cause) | The earlier `|| []` guard hid a backend response that omitted `roadmap.steps`. API now returns the full roadmap (regression test added) and the page also keeps existing steps; a failed toggle shows an inline error instead of blanking the page. |
| Route guard flash | ✅ Fixed | `useRequireAuth` returns `user` only when authorized, so a signed-in user with the wrong role never sees protected UI while being redirected (browser-verified for learner/mentor → `/admin`). |
| Profile editing wiped data | ✅ Fixed | `/profile/setup` now pre-fills the saved profile (previously saving the blank form silently erased skills and interests). |
| Idea list races | ✅ Fixed | Search is debounced (1 request per typed query, verified) and stale responses are ignored. |
| Idea card | ✅ Fixed | Difficulty colour used a dynamically built Tailwind class that is purged in production (and `text-clay-dark` doesn't exist); now static. Bookmark button no longer nested inside the link. |
| Buttons inside links | ✅ Fixed | New `ButtonLink`; `<Link><Button>` removed everywhere (invalid HTML / keyboard issues). |
| Label association | ✅ Fixed | `Input`/`Select`/`Textarea` generate an id (`useId`) so labels are tied to controls even when no id/name is passed. |
| Demo credentials on login page | ✅ Fixed | Shown only outside production builds (or with `NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS=true`); in production they advertised the shared `Password1` accounts. |

Verification: `tsc --noEmit` clean · `next lint` 0 warnings · `next build` 19/19 pages · backend 108/108 tests · 50/50 real-browser checks (anonymous browsing, 404, redirects, register → profile → personalised ideas → bookmark → start roadmap → toggle steps, session recovery incl. revoked session, logout, learner/mentor/admin guards, all five admin pages, admin search).
Not in this phase (by plan): feature gaps F5–F8 → Phase 5; visual/accessibility polish → Phase 6.

---

## 5d. Phase 4 status — Frontend/backend integration (completed)

Method: production frontend build + real API + isolated test DB, driven by headless Chrome. Each workflow asserts both what the **UI shows** and what the **database/API holds**. **37/37 checks pass** (plus 50/50 from Phase 3's browser run). No application code change was needed in this phase: the request/response contracts between the two apps matched in every workflow below; the earlier phases had already fixed the mismatches that did exist (step-toggle payload, role semantics, session refresh).

| Workflow | Verified end to end |
|---|---|
| Mentor application | Form surfaces the server's validation text (bio < 30 chars) → valid submit → duplicate application rejected with 409. |
| Admin approval | Pending count on the overview matches the API; application card shows applicant/headline/email; **Approve** removes it from the queue, promotes the user to `MENTOR`, moves the dashboard counters (pending −1 / approved +1) and sends the applicant a notification. |
| Mentor experience | Approved mentor's existing session opens `/mentors/dashboard`; the mentor is listed (name + headline) in the public directory. |
| Q&A | Learner question → appears on the mentor dashboard with asker and body → mentor answers in the UI → answer persisted for the asker and the asker is notified. |
| Content moderation | Mentor upload is `PENDING` and not public → admin **Approve**/**Reject** in the UI → only the approved item is public; `/resources` shows it and the type filter includes/excludes correctly; learner can mark it complete. |
| Reports | Learner report → appears in the admin queue with filer details → **Resolve** persists `RESOLVED` + `resolvedAt`. |
| Admin ideas | Create via UI → publicly searchable → delete via UI → gone from the API. |
| Filtering | Category filter (5 → 1 result, all matching) and combined category+difficulty agree exactly with the API's count; "Show Matches For Me" works for a learner without a profile (unscored list, no crash). |
| Account control | Admin search finds the exact user; **Deactivate** rejects the user's live token immediately and blocks login; **Activate** restores it; the admin cannot deactivate themself and sees "You cannot deactivate your own account". |

Observations carried into Phase 5/6 (no defect in the existing contracts, but gaps in coverage):
- Ideas list and admin users list show only the first page (20); the API paginates correctly but the UI has no pager / "load more".
- The admin can see a "Deactivate" button on their own row (server refuses it); should be disabled in the UI.
- No UI yet for asking a mentor a question, requesting a session, marking resources complete, notifications, filing reports, feedback; mentors cannot upload resources from the UI; admin idea form cannot attach skills/interests or a roadmap (so admin-created ideas can't be matched or started).
- The browser scripts used for Phases 3–4 will be turned into a committed, repeatable E2E suite in Phase 7.

---

## 6. Frontend ↔ backend integration map (static check)

All ~32 frontend API call sites resolve to **existing** backend routes with matching methods:
`/auth/{login,register,logout,me}`, `/profile/{skills,interests,me}`, `/ideas` (+`/:id`, `/:id/bookmark`, `/bookmarks/mine`), `/roadmaps/{progress/mine,:id/start,progress/:id/steps/:id}`, `/resources` (+`/:id/review`), `/mentors` (+`/apply`, `/applications/pending`, `/:id/review`, `/me/mentees`), `/questions/:id/answer`, `/admin/{users,users/:id/status,resources/pending,reports,reports/:id}`.
Runtime verification of payload shapes is Phase 4.

**Backend routes with no frontend consumer:** `PATCH /auth/change-password`, `POST /questions`, `GET /questions/mine`, `POST|GET|PATCH /sessions*`, `POST /resources`, `GET /resources/mine/uploaded`, `DELETE /resources/:id`, `POST /resources/:id/complete`, `POST /feedback`, `POST /reports`, `GET|PATCH /notifications*`, `GET /admin/{audit-logs,feedback}`, `PATCH|POST roadmap authoring`, `PATCH|GET /mentors/:id`.

---

## 7. Items that need *your* input (cannot be resolved by code alone)

1. **Neon database:** `backend/.env` points at a live remote DB. Please confirm whether it holds real data and whether the `Password1` demo accounts were seeded there (A10). I will not touch it; all testing uses a local database.
2. **Email verification (A9)** and **cloud file storage (Cloudinary)** require third-party credentials/providers. I will implement via env vars only if you want them; otherwise documented as limitations.
3. **Deployment (Phase 8):** any actual Vercel/Render deploy needs your explicit go-ahead and credentials.
