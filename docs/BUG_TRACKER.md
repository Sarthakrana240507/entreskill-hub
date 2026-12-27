# EntreSkill Hub — Bug Tracker

- **Updated:** 2026-12-26 (Phase 10)
- **Severity:** Critical (security or data loss, or app unusable) · High · Medium · Low
- **IDs:** A = auth/authz, B = backend API, D = database, F = frontend, P = deployment/CI, N = found or confirmed in the 2026-12-24 audit.
- **Phase** refers to [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).
- Original root causes and fix write-ups for fixed items are in [AUDIT_HISTORY.md](AUDIT_HISTORY.md).

Totals: **70 tracked · 64 fixed · 6 open** (A10 among the open items needs your input; A9 and F3 are blocked on a design or credential decision). Phase 8 closed N4, N11, D3 and D4 and found and fixed seven more (N15–N21). Phase 9 closed N2, N3, N5, N6, N10 and B13 and narrowed N1 to the Next 16 upgrade. Phase 10 closed F5 and N8 and fixed two regressions from the Zod 4 upgrade (N22, N23).

---

## 1. Open issues

Each open issue lists description, affected files, severity, root cause, proposed solution and testing requirement.

### Dependencies and infrastructure

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **N1** | **High** | Frontend is on `next@14.2.35`, the last 14.x release. `npm audit` still lists advisories (and the `postcss` copy bundled in Next) whose fix exists only in Next 16, which needs React 19. The app does not use most of the affected features (Image Optimizer remote patterns, rewrites, Server Actions, middleware, i18n, CSP nonces, custom WebSocket servers) and runs on Vercel, but the Server Components request-handling advisories are general. `frontend/package.json` | Whole 14.x line is affected | Plan a separate, tested upgrade to Next 16 and React 19 (a framework major, so it needs your go-ahead and a browser pass of every page). Until then the risk is documented in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) | `npm audit`, `tsc`, lint, tests, build, full browser suite | 9+ |
| **N7** | Low | `render.yaml` build uses `npm install` rather than `npm ci`, so installs are not reproducible. `render.yaml` | Blueprint default | Use `npm ci`. **Changing it redeploys production, so it needs your approval.** | Render build log | 9 |
| **N12** | Medium | The API allows 200 requests per IP per 15 minutes (`RATE_LIMIT_MAX`). People on a shared network (a campus or classroom) share that budget, and normal browsing of the app can use it up (found when a 3-user browser run on one IP hit HTTP 429). `backend/src/config/env.js`, `rateLimiter.js` | One global per-IP limit sized for single users | Raise the default (for example 600), keep it env-tunable, keep the stricter login and register limits; the header badge already polls only every 5 minutes. Changing the value on Render needs your approval. | Rate-limit test; load a page sequence and count requests | 9 |
| **A10** | **Needs your input** | The seed script once created demo accounts (admin, mentor, user) all with password `Password1`. The script no longer does this in production, but the Neon database may still contain them. | Earlier seed behaviour | **You** run `SELECT email, role FROM users;` in the Neon console and tell me the result. If they exist, deactivate them or change their passwords. I will not touch the live database without approval. | Confirm no known-password admin exists | 2 |

### Auth and security

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **F3** | Medium | Access and refresh tokens are stored in JS-readable cookies. Any XSS exposes a 7-day credential. **Partly mitigated (Phase 10): the frontend now sends a Content-Security-Policy that stops an injected script sending data to any site except this one and the API; the cookies themselves are unchanged.** `frontend/lib/session.ts`, `frontend/lib/api.ts` | SPA calls a cross-origin API (Vercel ↔ Render), so httpOnly cookies need a backend cookie session design | Option A: backend sets an httpOnly, `Secure` refresh cookie; frontend keeps only the short-lived access token in memory. Caution: because the API (onrender.com) and the site (vercel.app) are different sites, a `SameSite=None` cookie is a third-party cookie, which Safari already blocks and Chrome is restricting, so login could break for some users. The robust way is to make the API same-site (for example a Vercel rewrite so the browser only talks to the frontend's own domain, or a custom domain for both), which changes the deployment and needs testing on the real domains. Option B: accept and document. | Auth test suite updated; browser run of login, reload, logout, refresh on the real origin pair | 2 |
| **A9** | Medium | `isEmailVerified` exists but there is no verification flow. `backend/prisma/schema.prisma`, `authController.js` | No email provider configured | Needs an email provider and credentials from you. Otherwise documented as a known limitation. | — | 2 / 9 |

### Backend behaviour

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|

### Frontend

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|

---

## 2. Fixed issues

| ID | Sev | Issue | Fixed in |
|---|---|---|---|
| N2 | High | Frontend `axios` and transitive `follow-redirects`, `nanoid`, `source-map-js` advisories. Lockfile refreshed; `npm audit` now lists only Next and its bundled `postcss` (see N1) | `c68698f` |
| N3 | High | Backend advisories (`compression`, `js-yaml`, `morgan`, `swagger-jsdoc`, `body-parser`, `qs`, `proxy-addr`, `cross-spawn`, `brace-expansion`, `fast-uri`, `tar`). `npm audit fix` plus `bcrypt` 5 → 6 (which drops the vulnerable install-time `tar`/`node-pre-gyp` chain; same API, existing password hashes still verify). `npm audit` reports 0 vulnerabilities and all tests pass | `c68698f` |
| N5 | Medium | CI moved to Node 20; added a frontend type-check step (after the build, which generates `next-env.d.ts`) and report-only `npm audit` steps in both jobs | `c68698f` |
| N6 | Medium | `backend/.dockerignore` added (keeps `.env`, `node_modules`, tests out of the build; before, `COPY . .` copied the host's `node_modules` over the image's). Dockerfile moved to Node 20 Alpine with OpenSSL for Prisma, runs as the unprivileged `node` user, health check follows `PORT`, and the migrate step is documented. Reviewed and the install and boot rehearsed locally; `docker build` itself was **not** run (Docker is not installed on this machine) | `c68698f` |
| N10 | Medium | Markdown replacements for the outdated `.docx` documents: `USER_GUIDE.md`, `API_REFERENCE.md` (generated), `DEPLOYMENT.md`, `TEST_REPORT.md`, `SECURITY_REVIEW.md`, `KNOWN_LIMITATIONS.md`; README refreshed. The `.docx` files are kept | `c68698f` |
| B13 | Low | 16 registered routes were missing from the OpenAPI file and a few summaries were wrong (register said it accepts `role: MENTOR`). All 57 routes are documented; `npm run docs:check` and a test keep them in step | `c68698f` |
| F5 | Medium | The admin idea form now sets everything an idea needs: skills with an importance of 1–5, interests, the launch roadmap (steps with phase, title, instructions and days; reorder and remove), and a Published switch. Ideas can be edited, published and unpublished from the list, and drafts are listed for admins (marked Draft; the API takes `includeDrafts`, admin only). New ideas are saved as drafts until Published is ticked. A failed roadmap save after the idea saved is reported, and a retry updates the idea instead of creating a second one | `0e7df13` |
| N8 | Medium | The public ideas list and the admin ideas list have Previous/Next controls (the admin users list already had one); changing a search or filter returns to page 1 | `0e7df13` |
| N22 | High | **Regression from the Zod 4 upgrade (Phase 8):** a signed-in user always received the personalised ranked idea list, because the default for `recommended` was the string `'false'` (truthy) and Zod 4 returns a default without running the transform. Found while building the admin idea form; live from `5f22fc9` until `c5cf393` | `c5cf393` |
| N23 | High | **Regression from the Zod 4 upgrade (Phase 8):** `PATCH /ideas/:id` applied the create defaults, so naming only a title published a draft, reset `timeToLaunchDays` to 30 and deleted every skill and interest. Reachable only by admins calling the API (the admin page had no edit form). The update schema now has no defaults | `c5cf393` |
| N15 | High | Ticking several roadmap steps at once could leave the stored progress percentage too low (lost update): each request counted only its own uncommitted change | `8d01290` |
| N16 | Medium | Double clicks and simultaneous calls: starting a roadmap or saving an idea answered 409/404, and several answers to one question could overwrite each other. Start and save are now idempotent; the first answer is final and a second gets 409 | `8d01290` |
| N17 | High | A very large `page` number made every list endpoint return HTTP 500. `page` is capped at 1,000,000 and body arrays at 200 entries | `8d01290` |
| N18 | Medium | Lists had no tiebreaker, so rows with equal sort values could repeat or go missing between pages (the mentor directory returned duplicates) | `8d01290` |
| N19 | Medium | Idea lists did not report which ideas the signed-in user had saved, so after a reload a saved idea offered "Add bookmark" and a click removed it (found by the new journey test). Lists now return `isBookmarked` | `8d01290` |
| N20 | Medium | Editing a roadmap recalculated each enrolled learner in a loop inside one transaction, which would hit the time limit for large cohorts. Now one set-based statement | `8d01290` |
| N21 | Low | Test infrastructure: on macOS the backend suite failed about one run in six, because another local program was listening on a port the test server was given. Tests now share one server bound to 127.0.0.1 per file (`jest.setupAfterEnv.js`); 20 consecutive full runs passed | `8d01290` |
| N4 | High | `zod@3` advisory. Backend moved to Zod 4.6.7 (one code change, `err.issues`); the unused frontend copy was removed (N11) | `8d01290` |
| N11 | Low | Unused `zod` dependency removed from the frontend | `8d01290` |
| D3 | Low | `BusinessIdea.createdById` and `Resource.uploadedById` now have foreign keys with `ON DELETE SET NULL` (migration `20261224090000_owner_foreign_keys`; it first clears only pointers to accounts that no longer exist). `AuditLog.targetId` stays loose on purpose | `0738e9f` |
| D4 | Low | `budgetRange` stays a string column; the Zod schema already accepts only the four allowed values, so no data migration is needed | no change |
| N13 | High | An approved mentor opening `/mentors/apply` triggered an endless request loop (thousands per second) that used up the per-IP rate limit. Found by the Phase 7 sweep; the bug came from Phase 5 | `1156f7d` |
| N14 | Medium | Admin pages were wider than a phone screen (fixed-width side menu, hidden table heading outside its scroll box) | `1156f7d` |
| F8 | Medium | No way to manage bookmarks: the idea page now has a Save / Saved button and the dashboard lists saved ideas with a Remove button | `1156f7d` |
| N9 | Low | An admin saw a working Deactivate button on their own row | `aa76455` |
| B7 | Medium | Session ownership and transition rules, past dates, questions to non-approved mentors | `e91db1a` |
| B9 | Medium | Rejected applicants could never re-apply; suspension unused | `e91db1a` |
| B10 | Medium | Mentors could list other mentors' pending or rejected uploads | `e91db1a` |
| A12 | Low | No way to edit the account name; no "mark all notifications read" | `e91db1a` |
| F4b | Low | Mentor dashboard never showed or managed sessions | `e91db1a` |
| F6 | Medium | Mentor rejection used a hard-coded reason | `e91db1a` |
| F7 | Medium | No resource upload UI, status tabs or mark-complete button | `e91db1a` |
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

Also fixed in `1156f7d` (Phase 7, no earlier ID): bare "Loading…" text on 16 pages and sections (now placeholders announced to screen readers); every page shared one browser tab title; no skip-to-content link; the browser `confirm()` dialog for deleting an idea (now the in-page confirmation); error and success banners not announced to screen readers; starting a roadmap gave no link to it and a failed start replaced the whole idea page with an error; idea prices unformatted (now Indian grouping, for example ₹1,50,000); unlabelled hours slider, skill and interest chips with no selected state, step buttons all named just "Mark as complete"; step buttons shown to visitors who cannot use them; double-clicking a step could send two requests; phone menu button had no state, was too small and stayed open after navigating; the Report, Save-idea and proficiency controls were too small to tap; the missing-roadmap and idea-not-found pages gave no way forward; a deleted-idea message and empty state were missing on the admin ideas page.

Also fixed in `aa76455` (Phase 6, no earlier ID): dashboard labels that hid what was counted (learners only, drafts included in the idea total); no audit entries for idea, roadmap, resource create/delete or report actions; audit log capped at 100 entries with raw IDs; no feedback or audit screens; reports could point at items that do not exist and could be filed repeatedly; deleting a missing idea was an unhandled database error.

Also fixed in `77c6a0f` (found during browser verification, no earlier ID): roadmap list emptying after a step toggle, profile edit erasing saved data, route-guard flash, idea-card purged Tailwind class, nested button-in-link markup, unassociated form labels, demo credentials shown on the production login page.

Superseded or informational: **P2** (counted under N6), **P4/P5** (counted under N5 and N7), **P6** (acceptable as is), **D5** (rule: schema changes need a new migration, never edit `init`), **A9** moved to Open.

---

## 3. Verification status of fixes

Every fixed item above is covered by the backend suite (351 tests after Phase 8; 165 before it) (57 of them added in Phases 5 and 6 and mutation-checked, meaning each rule was deliberately broken once to confirm a test fails) or by a real-browser run. The committed browser runs are `e2e/phase5-mentorship.mjs` (34 checks), `e2e/phase6-admin.mjs` (20 checks), `e2e/phase7-ux.mjs` (17 checks; the request-loop check was mutation-tested: restoring the old code makes it fail with 2,832 requests in 2.5 seconds) and the strict responsive and accessibility sweep `e2e/ux-audit.mjs` (62 page views, no findings). The earlier Phase 3 and 4 browser runs (50 and 37 checks) were not committed and cannot be re-run; turning them into a committed suite is in roadmap Phase 8.

### Phase 8 evidence

- Backend: 14 suites, 351 tests pass on Zod 4 (new: 12 concurrency, 117 pagination boundaries, 49 security, 7 data-integrity). The full suite ran 20 times in a row without a failure.
- Frontend: 68 component and route-guard tests (`npm test`, now a CI step), `tsc`, lint and build clean.
- Browser: `npm run suite` in `e2e/` builds a throw-away database and runs all five scripts: phase5 34/34, phase6 18/18 (2 not applicable), phase7 17/17, journey 15/15, ux-audit 62 page views with no findings.
- Mutation checks: for the security, route-guard and recalculation tests, a protection was removed on purpose and the matching test was confirmed to fail, then restored.
- Query review: no per-row query loops on read paths. On 400,000 audit rows the first audit-log page took 24 ms before the new sort indexes and 0.02 ms after; the same for feedback, reports and users.
- Details of the security work: [SECURITY_REVIEW.md](SECURITY_REVIEW.md).

### Phase 9 evidence

- Backend: 15 suites, 356 tests pass (coverage 94.98 % statements, 80.86 % branches); `npm audit`: 0 vulnerabilities; lint clean; `npm run docs:check`: 57 of 57 routes documented.
- Frontend: 68 tests, `tsc`, lint and production build clean on Next 14.2.35.
- Browser suite on the upgraded stack: phase5 34/34, phase6 18/18 (2 not applicable), phase7 17/17, ux-audit 62 page views with no findings; journey 15/15 (three consecutive runs after fixing a race in the test itself: it read the dashboard the moment the greeting appeared, before the roadmap list had loaded).
- Details: [TEST_REPORT.md](TEST_REPORT.md), [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

### Phase 10 evidence

- Backend: 16 suites, 367 tests (11 new in `phase10.ideaAdmin`); lint clean; `docs:check` 57 of 57.
- Frontend: 12 files, 99 tests (31 new: form logic and the form component); `tsc`, lint and build clean. Mutation checks: dropping step ids on edit fails 3 tests, forgetting the saved idea id on a partial failure fails 1.
- Browser: new `phase10-admin-ideas.mjs` (12 checks: create a draft with skill, interest and two steps, edit, reorder, publish, unpublish, delete, the pager on the public and admin lists, and the Content-Security-Policy); phase5 34/34, phase6 18/18, phase7 17/17 (its idea creation now ticks Published), journey 15/15, ux-audit 62 page views with no findings.
