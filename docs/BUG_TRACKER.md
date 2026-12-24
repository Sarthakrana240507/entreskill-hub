# EntreSkill Hub — Bug Tracker

- **Updated:** 2026-12-24 (commit `6e54f81`)
- **Severity:** Critical (security or data loss, or app unusable) · High · Medium · Low
- **IDs:** A = auth/authz, B = backend API, D = database, F = frontend, P = deployment/CI, N = found or confirmed in the 2026-12-24 audit.
- **Phase** refers to [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).
- Original root causes and fix write-ups for fixed items are in [AUDIT_HISTORY.md](AUDIT_HISTORY.md).

Totals: **58 tracked · 32 fixed · 26 open** (A10 among the open items needs your input; A9 and F3 are blocked on a design or credential decision).

---

## 1. Open issues

Each open issue lists description, affected files, severity, root cause, proposed solution and testing requirement.

### Dependencies and infrastructure

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **N1** | **Critical** | Frontend runs `next@14.2.5`, which has critical and high advisories (image optimizer, DoS, response injection). `frontend/package.json` | Version pinned exactly at an old patch | Bump to `14.2.35` (same major). Do not jump to Next 15. | `npm audit`, `tsc`, lint, build, then a browser run of the main routes | 1 |
| **N2** | High | `axios` (frontend) high advisory, plus transitive `follow-redirects`, `nanoid`, `postcss`, `source-map-js`. `frontend/package-lock.json` | Outdated lockfile | `npm update axios` and lockfile refresh; no API change | Same as N1; login and refresh-interceptor flow in a browser | 1 |
| **N3** | High | Backend advisories: direct `compression`, `js-yaml`, `morgan`, `swagger-jsdoc`; transitive `tar` (via `bcrypt` → `node-pre-gyp`), `cross-spawn`, `proxy-addr`, `body-parser`, `brace-expansion`, `fast-uri`. `backend/package-lock.json` | Outdated lockfile | `npm audit fix` (non-breaking only), re-run all tests. Check that `bcrypt` still installs on Render's Node. | 108 tests, lint, local boot, `/health/ready` | 1 |
| **N4** | High | `zod@3` advisory (memory exhaustion on huge collections) in both apps. Fix is Zod 4, a breaking major. | Upstream advisory | Frontend: remove (see N11). Backend: evaluate the Zod 4 migration cost, or keep 3.x and cap request body (already 1 MB) and document the residual risk. | If migrated: all validator tests | 8 |
| **N5** | Medium | CI uses Node 18 (EOL); no `npm audit` step; no explicit `tsc` step. `.github/workflows/ci.yml` | Written before the stack was audited | Node 20; add `tsc --noEmit` and a non-blocking `npm audit` step; fix the port | Push to a branch and confirm CI green | 1 |
| **N6** | Medium | `backend/Dockerfile` has no `.dockerignore`, so `node_modules` and `.env` enter the build context; base image is Node 18 (EOL); `migrate deploy` is not run. `backend/Dockerfile` | Missing file | Add `.dockerignore` (`node_modules`, `.env*`, `coverage`); move to `node:20-alpine`; document the migrate step | `docker build` if Docker is available; otherwise review only (state that) | 9 |
| **N7** | Low | `render.yaml` build uses `npm install` rather than `npm ci`, so installs are not reproducible. `render.yaml` | Blueprint default | Use `npm ci`. **Changing it redeploys production, so it needs your approval.** | Render build log | 9 |
| **N10** | Medium | The 10 `.docx` documents (PRD, SRS, API, guides) predate the fixes and say port 5000 and other outdated things. `docs/*.docx` | Not updated with the code | Add Markdown equivalents for what changed (API reference, deployment, testing); leave the `.docx` files in place | Link and command check | 9 |
| **N11** | Low | Frontend declares `zod` but nothing imports it. `frontend/package.json` | Leftover dependency | Remove it (also clears a frontend advisory) | Build, grep for imports | 1 |
| **A10** | **Needs your input** | The seed script once created demo accounts (admin, mentor, user) all with password `Password1`. The script no longer does this in production, but the Neon database may still contain them. | Earlier seed behaviour | **You** run `SELECT email, role FROM users;` in the Neon console and tell me the result. If they exist, deactivate them or change their passwords. I will not touch the live database without approval. | Confirm no known-password admin exists | 2 |

### Auth and security

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **F3** | Medium | Access and refresh tokens are stored in JS-readable cookies. Any XSS exposes a 7-day credential. `frontend/lib/session.ts`, `frontend/lib/api.ts` | SPA calls a cross-origin API (Vercel ↔ Render), so httpOnly cookies need a backend cookie session design | Option A: backend sets an httpOnly, `Secure`, `SameSite=None` refresh cookie; frontend keeps only the short-lived access token in memory. Option B: accept and document. Recommend A. | Auth test suite updated; browser run of login, reload, logout, refresh on the real origin pair | 2 |
| **A9** | Medium | `isEmailVerified` exists but there is no verification flow. `backend/prisma/schema.prisma`, `authController.js` | No email provider configured | Needs an email provider and credentials from you. Otherwise documented as a known limitation. | — | 2 / 9 |

### Backend behaviour

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **B7** | Medium | Only the mentor can update a session; the requester cannot cancel. No status-transition rules, `scheduledAt` may be in the past, questions can target non-approved mentors. `mentorController.js` (session handlers) | Minimal first implementation | Requester may set `CANCELLED` only; allowed transitions `REQUESTED → CONFIRMED/CANCELLED`, `CONFIRMED → COMPLETED/CANCELLED`; reject past dates; target must be `APPROVED` | New tests: ownership, transitions, past date, wrong mentor | 5 |
| **B9** | Medium | A rejected applicant can never re-apply (409 forever); the `SUSPENDED` status is never used. `mentorController.js:11` | Any existing profile blocks `apply` | Allow re-apply when status is `REJECTED`; add suspend to the review endpoint | Apply → reject → re-apply → approve; suspend revokes `MENTOR` | 5 |
| **B10** | Medium | A `MENTOR` can list resources of any status, including other mentors' pending or rejected uploads. `resourceController.js:12-16` | `isPrivileged` includes mentors | Mentors see `APPROVED` plus their own uploads; admins see all | Test as USER, MENTOR (own and others'), ADMIN | 5 |
| **A12** | Low | No endpoint to edit account basics (name) and no "mark all notifications read". `authRoutes.js`, `miscRoutes.js` | Not built | Add `PATCH /auth/me` (name only, whitelist) and `PATCH /notifications/read-all` | Validation and ownership tests | 5 |
| **B13** | Low | Swagger `paths.yaml` documents fewer paths than the 53 route handlers. `backend/src/docs/paths.yaml` | Docs lag routes | Script that diffs registered routes against documented paths; fill the gaps | The diff script reports 0 gaps | 9 |
| **D3** | Low | `Resource.uploadedById`, `BusinessIdea.createdById`, `AuditLog.targetId` have no FK. Orphans are possible. `schema.prisma` | Deliberate loose coupling | Keep for `AuditLog`; add FK with `SET NULL` for the other two via an additive migration, after checking existing data | Migration against a copy of the data; never destructive | 8 |
| **D4** | Low | `SkillProfile.budgetRange` is a free string validated only in Zod. `schema.prisma` | Early modelling | Keep the string (an enum needs a data migration of live rows); enforce the allowed values in Zod only | Validator test | 8 |

### Frontend

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **N8** | Medium | Ideas list and admin users list show only the first page (20 items); no pager. `frontend/app/ideas/page.tsx`, `frontend/app/admin/users/page.tsx` | API paginates; UI never requests page 2 | Add Previous/Next controls using the existing button styles | Seed >20 rows locally; browser check at page boundaries | 4 / 6 |
| **N9** | Low | An admin sees a Deactivate button on their own row (server refuses it). `frontend/app/admin/users/page.tsx:88` | No self-check in the UI | Disable the button for the signed-in admin | Browser check | 6 |
| **F5** | Medium | Admin idea form creates ideas with no skills, interests or roadmap, so the recommender cannot score them and users cannot start them. No edit or publish toggle, and unpublished ideas are invisible in the list. `frontend/app/admin/ideas/page.tsx` | Form never wired to the full API | Add skill and interest pickers, roadmap steps, edit, publish toggle; list including drafts | API and browser: create → publish → recommended → start | 4 / 6 |
| **F6** | Medium | Mentor rejection sends a hard-coded reason string. `frontend/app/admin/mentors/page.tsx:34` | No input | Reason textarea in the existing card style | Browser check; reason persisted | 5 / 6 |
| **F7** | Medium | Admin sees only pending resources and cannot create or review the rest; mentors cannot upload; learners cannot mark complete. `app/admin/resources`, `app/resources` | UI built for the first workflow only | Upload form (mentor/admin), status tabs, "Mark complete" button wired to `/resources/:id/complete` | Browser run for USER, MENTOR, ADMIN | 5 |
| **F8** | Medium | No UI for asking a mentor a question, requesting a session, notifications, feedback, filing reports, change password, bookmarks management. All have API endpoints. | UI never built | Add the smallest pages or panels using existing components; no dummy controls | Per-feature API plus browser run | 5 / 6 / 7 |
| **F4b** | Low | Mentor dashboard fetches sessions but never renders them or lets the mentor act. `frontend/app/mentors/dashboard/page.tsx` | Unfinished | Render sessions with confirm / complete / cancel | Browser run | 5 |

---

## 2. Fixed issues

| ID | Sev | Issue | Fixed in |
|---|---|---|---|
| A1 | High | Refresh-token collisions made login or register return 409 | `4bf39c8` |
| A2 | Critical | Anyone could self-register as `MENTOR` | `726d808` |
| A3 | High | Approving a mentor never granted the `MENTOR` role | `726d808` |
| A4 | High | Notification IDOR (read or mark any user's notification) | `726d808` |
| A5 | Medium | Stale role / deactivated users kept access until token expiry | `726d808` |
| A6 | Medium | Refresh expiry hard-coded; no reuse detection | `726d808` |
| A7 | Medium | Rate limiter ignored the proxy (no `trust proxy`) | `4bf39c8` |
| A8 | Medium | Blunt `/auth` rate limiter | `726d808` |
| A11 | Low | `/api-docs` public in production | `726d808` |
| B1 | High | `?recommended=false` parsed as `true` | `4bf39c8` |
| B2 | High | Unpublished ideas and roadmaps readable by anyone | `4bf39c8` |
| B3 | High | Editing a roadmap wiped every learner's progress | `4bf39c8` |
| B4 | Medium | Unvalidated admin and mentor list queries | `4bf39c8` |
| B5 | Medium | Inconsistent pagination | `4bf39c8` |
| B6 | Medium | Step-progress guards, `NaN` percent | `4bf39c8` |
| B8 | Medium | Completing unknown or non-approved resources | `4bf39c8` |
| B11 | Low | Resource review had no validation | `4bf39c8` |
| B12 | Low | Logs leaked tokens, hashes and passwords | `726d808` |
| B14 | Low | 12 ESLint warnings | `4bf39c8` |
| B15 | Low | No startup DB check; no readiness probe | `4bf39c8` |
| D1 | Medium | Raw refresh tokens stored in the DB | `726d808` |
| D2 | Low | Missing lookup indexes | `4bf39c8` |
| F1 | High | Silent logout 15 minutes after login | `77c6a0f` |
| F2 | Medium | Hung request queue when refresh failed | `77c6a0f` |
| F4 | High | Mentor path depended on a role the backend never set | `77c6a0f` |
| F9, F10, F11, F12 | Low | Hook warning, `any`, permissive image hosts, missing error / not-found pages | `77c6a0f` |
| P1 | High | `prisma` CLI was a devDependency but needed at install | `4bf39c8` |
| P3 | Medium | Invalid `@secret` env reference in `vercel.json` | `da34297` |
| P7 | Medium | Tests could run against the remote Neon DB | `4bf39c8` |

Also fixed in `77c6a0f` (found during browser verification, no earlier ID): roadmap list emptying after a step toggle, profile edit erasing saved data, route-guard flash, idea-card purged Tailwind class, nested button-in-link markup, unassociated form labels, demo credentials shown on the production login page.

Superseded or informational: **P2** (counted under N6), **P4/P5** (counted under N5 and N7), **P6** (acceptable as is), **D5** (rule: schema changes need a new migration, never edit `init`), **A9** moved to Open.

---

## 3. Verification status of fixes

Every fixed item above is covered by the 108-test backend suite or by the earlier real-browser runs (50 checks for Phase 3 and 37 for Phase 4 of the earlier numbering). The 2026-12-24 re-run confirms the backend suite and the frontend build are still green. The browser scripts from those runs were not committed, so the browser results cannot be re-run today. Turning them into a committed E2E suite is in roadmap Phase 8.
