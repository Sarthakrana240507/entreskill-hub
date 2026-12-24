# EntreSkill Hub — Bug Tracker

- **Updated:** 2026-12-24 (Phase 8)
- **Severity:** Critical (security or data loss, or app unusable) · High · Medium · Low
- **IDs:** A = auth/authz, B = backend API, D = database, F = frontend, P = deployment/CI, N = found or confirmed in the 2026-12-24 audit.
- **Phase** refers to [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).
- Original root causes and fix write-ups for fixed items are in [AUDIT_HISTORY.md](AUDIT_HISTORY.md).

Totals: **68 tracked · 54 fixed · 14 open** (A10 among the open items needs your input; A9 and F3 are blocked on a design or credential decision). Phase 8 closed N4, N11, D3 and D4 and found and fixed seven more (N15–N21).

---

## 1. Open issues

Each open issue lists description, affected files, severity, root cause, proposed solution and testing requirement.

### Dependencies and infrastructure

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **N1** | **Critical** | Frontend runs `next@14.2.5`, which has critical and high advisories (image optimizer, DoS, response injection). `frontend/package.json` | Version pinned exactly at an old patch | Bump to `14.2.35` (same major). Do not jump to Next 15. | `npm audit`, `tsc`, lint, build, then a browser run of the main routes | 1 |
| **N2** | High | `axios` (frontend) high advisory, plus transitive `follow-redirects`, `nanoid`, `postcss`, `source-map-js`. `frontend/package-lock.json` | Outdated lockfile | `npm update axios` and lockfile refresh; no API change | Same as N1; login and refresh-interceptor flow in a browser | 1 |
| **N3** | High | Backend advisories: direct `compression`, `js-yaml`, `morgan`, `swagger-jsdoc`; transitive `tar` (via `bcrypt` → `node-pre-gyp`), `cross-spawn`, `proxy-addr`, `body-parser`, `brace-expansion`, `fast-uri`. `backend/package-lock.json` | Outdated lockfile | `npm audit fix` (non-breaking only), re-run all tests. Check that `bcrypt` still installs on Render's Node. | 108 tests, lint, local boot, `/health/ready` | 1 |
| **N5** | Medium | CI uses Node 18 (EOL); no `npm audit` step; no explicit `tsc` step. `.github/workflows/ci.yml` | Written before the stack was audited | Node 20; add `tsc --noEmit` and a non-blocking `npm audit` step; fix the port | Push to a branch and confirm CI green | 1 |
| **N6** | Medium | `backend/Dockerfile` has no `.dockerignore`, so `node_modules` and `.env` enter the build context; base image is Node 18 (EOL); `migrate deploy` is not run. `backend/Dockerfile` | Missing file | Add `.dockerignore` (`node_modules`, `.env*`, `coverage`); move to `node:20-alpine`; document the migrate step | `docker build` if Docker is available; otherwise review only (state that) | 9 |
| **N7** | Low | `render.yaml` build uses `npm install` rather than `npm ci`, so installs are not reproducible. `render.yaml` | Blueprint default | Use `npm ci`. **Changing it redeploys production, so it needs your approval.** | Render build log | 9 |
| **N10** | Medium | The 10 `.docx` documents (PRD, SRS, API, guides) predate the fixes and say port 5000 and other outdated things. `docs/*.docx` | Not updated with the code | Add Markdown equivalents for what changed (API reference, deployment, testing); leave the `.docx` files in place | Link and command check | 9 |
| **N12** | Medium | The API allows 200 requests per IP per 15 minutes (`RATE_LIMIT_MAX`). People on a shared network (a campus or classroom) share that budget, and normal browsing of the app can use it up (found when a 3-user browser run on one IP hit HTTP 429). `backend/src/config/env.js`, `rateLimiter.js` | One global per-IP limit sized for single users | Raise the default (for example 600), keep it env-tunable, keep the stricter login and register limits; the header badge already polls only every 5 minutes. Changing the value on Render needs your approval. | Rate-limit test; load a page sequence and count requests | 9 |
| **A10** | **Needs your input** | The seed script once created demo accounts (admin, mentor, user) all with password `Password1`. The script no longer does this in production, but the Neon database may still contain them. | Earlier seed behaviour | **You** run `SELECT email, role FROM users;` in the Neon console and tell me the result. If they exist, deactivate them or change their passwords. I will not touch the live database without approval. | Confirm no known-password admin exists | 2 |

### Auth and security

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **F3** | Medium | Access and refresh tokens are stored in JS-readable cookies. Any XSS exposes a 7-day credential. `frontend/lib/session.ts`, `frontend/lib/api.ts` | SPA calls a cross-origin API (Vercel ↔ Render), so httpOnly cookies need a backend cookie session design | Option A: backend sets an httpOnly, `Secure`, `SameSite=None` refresh cookie; frontend keeps only the short-lived access token in memory. Option B: accept and document. Recommend A. | Auth test suite updated; browser run of login, reload, logout, refresh on the real origin pair | 2 |
| **A9** | Medium | `isEmailVerified` exists but there is no verification flow. `backend/prisma/schema.prisma`, `authController.js` | No email provider configured | Needs an email provider and credentials from you. Otherwise documented as a known limitation. | — | 2 / 9 |

### Backend behaviour

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **B13** | Low | Swagger `paths.yaml` documents fewer paths than the 53 route handlers. `backend/src/docs/paths.yaml` | Docs lag routes | Script that diffs registered routes against documented paths; fill the gaps | The diff script reports 0 gaps | 9 |

### Frontend

| ID | Sev | Description and affected files | Root cause | Proposed solution | Testing requirement | Phase |
|---|---|---|---|---|---|---|
| **N8** | Medium | Ideas list and admin users list show only the first page (20 items); no pager. `frontend/app/ideas/page.tsx`, `frontend/app/admin/users/page.tsx` | API paginates; UI never requests page 2 | Add Previous/Next controls using the existing button styles | Seed >20 rows locally; browser check at page boundaries | 4 / 6 |
| **F5** | Medium | Admin idea form creates ideas with no skills, interests or roadmap, so the recommender cannot score them and users cannot start them. No edit or publish toggle, and unpublished ideas are invisible in the list. `frontend/app/admin/ideas/page.tsx` | Form never wired to the full API | Add skill and interest pickers, roadmap steps, edit, publish toggle; list including drafts | API and browser: create → publish → recommended → start | 4 / 6 |

---

## 2. Fixed issues

| ID | Sev | Issue | Fixed in |
|---|---|---|---|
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
