# EntreSkill Hub — Bug Tracker

- **Updated:** 2026-12-26 (Phase 10)
- **Severity:** Critical (security or data loss, or app unusable) · High · Medium · Low
- **IDs:** A = auth/authz, B = backend API, D = database, F = frontend, P = deployment/CI, N = found or confirmed in the 2026-12-24 audit.
- **Phase** refers to [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).
- Original root causes and fix write-ups for fixed items are in [AUDIT_HISTORY.md](AUDIT_HISTORY.md).

Totals: **71 tracked · 68 fixed · 3 open** (A10 among the open items needs your input; A9 and F3 are blocked on a design or credential decision). Phase 8 closed N4, N11, D3 and D4 and found and fixed seven more (N15–N21). Phase 9 closed N2, N3, N5, N6, N10 and B13 and narrowed N1 to the Next 16 upgrade. Phase 10 closed F5, N8, N7, N12 and N1 (Next 16) and fixed two regressions from the Zod 4 upgrade (N22, N23).

---

## 1. Open issues

Each open issue lists description, affected files, severity, root cause, proposed solution and testing requirement.

### Dependencies and infrastructure

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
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
| N1 | High | Frontend moved to `next@16.5.3` (kept on React 18, which Next 16 supports, so no React 19 migration). `npm audit --omit=dev`: 0 vulnerabilities (was: critical `next` and high `postcss`). Next 16 removed `next lint`, so linting now runs ESLint 9 with a flat config (`frontend/eslint.config.mjs`); one new React-Compiler rule that flags the app's fetch-in-effect pattern is switched off with the reason written beside it, and two deliberate cases are marked inline. Dev-only tooling advisories remain (vitest, vite, jsdom, esbuild: test runner and dev server, never shipped; fixing them is a separate major upgrade of the test tools) | `3bc9c8e` |
| N24 | Medium | **The design's fonts never loaded.** `globals.css` imported Fraunces, Inter and JetBrains Mono with `@import` in the middle of the file; browsers ignore an `@import` that is not first, so the live site made no request to Google Fonts and showed fallback fonts (Georgia and system fonts). Found because Next 16's builder rejects that placement. Fonts are now loaded with `next/font` (downloaded at build, served from the site), the Google domains are removed from the Content-Security-Policy, and a browser check proves the fonts load. **Visible change: headings, body and mono text now use the intended typefaces** | `3bc9c8e` |
| N7 | Low | Render's build command now uses `npm ci` (reproducible installs from the lockfile). Rehearsed from a clean checkout of the tracked files: `npm ci`, `prisma generate` and loading the runtime dependencies all succeed. Takes effect when Render applies `render.yaml`; if the service was created by hand in the dashboard, set the same build command there | `0fb33e2` |
| N12 | Medium | The default per-IP limit is now 600 requests per 15 minutes (was 200), so a classroom or office on one connection is not locked out by ordinary browsing. Still tunable with `RATE_LIMIT_MAX`; login (10 failed attempts) and register (20 per hour) limits are unchanged. Covered by a config test. If `RATE_LIMIT_MAX` is set in the Render dashboard it overrides this | `0fb33e2` |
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

### Next 16 upgrade evidence (N1, N24)

- Frontend: 12 files, 99 tests, `tsc`, ESLint and the production build (Turbopack) clean on Next 16.5.3; `npm audit --omit=dev` 0 vulnerabilities.
- Browser: all six scripts pass on the Next 16 build: phase5 34/34, phase6 18/18 (2 not applicable), phase7 17/17, journey 15/15, phase10 13/13 (new: the fonts load from this site, no request to another site), ux-audit 62 page views with no findings.
