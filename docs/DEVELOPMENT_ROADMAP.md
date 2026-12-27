# EntreSkill Hub — Development Roadmap

Plan for taking the existing application to production quality, using the Phase 0–9 structure. Updated 2026-12-26 (Phase 10).

**Rules for every phase:** modify the existing project only; keep the current design and CSS; reuse existing components; never force-push; never commit secrets; never write to the live Neon database or redeploy by hand without approval; push each phase only after lint, tests and build pass; stop and report if blocked.

**Already delivered before this plan** (earlier sessions, numbered differently): backend stabilisation, authentication hardening, frontend session and UI repair, and browser-verified integration of the main workflows. Each phase below therefore lists what is **already done** and what is **left**. Issue IDs refer to [BUG_TRACKER.md](BUG_TRACKER.md).

| Phase | Name | Status |
|---|---|---|
| 0 | Repository audit and baseline | ✅ This commit |
| 1 | Stabilisation and dependency fixes | ✅ Done in Phase 9 (`c68698f`), (including the Next 16 upgrade, done in Phase 10) |
| 2 | Authentication and security | 🟡 Mostly done; 3 items left |
| 3 | Profile and recommendations | 🟡 Working; verification and polish left |
| 4 | Business ideas and roadmaps | ✅ Done in Phase 10 (`0e7df13`): ideas pager and the full admin idea form |
| 5 | Resources and mentorship | ✅ Delivered in `e91db1a` |
| 6 | Admin dashboard and management | ✅ Delivered in `aa76455` (admin idea editing stays with Phase 4) |
| 7 | UX and reliability | ✅ Delivered in `1156f7d` |
| 8 | Testing and hardening | ✅ Delivered in `8d01290` |
| 9 | Deployment and final release | ✅ Delivered in `c68698f`; items that need your approval are listed below |
| 10 | Open items (added after the plan) | 🟡 F5 and N8 done in `0e7df13`; the rest needs your decisions |

---

## Phase 0 — Audit and baseline ✅

- **Delivered:** `PROJECT_AUDIT.md`, `BUG_TRACKER.md`, `DEVELOPMENT_ROADMAP.md`, `EXISTING_ARCHITECTURE.md`; baseline re-run; live site and API checked read-only; old audit kept as `AUDIT_HISTORY.md`.
- **Baseline:** backend lint clean, 108/108 tests, frontend tsc/lint/build clean, 16 + 7 dependency advisories.
- **Needs from you:** answer for BUG-A10 (are demo accounts in Neon?).

## Phase 1 — Stabilisation

- **Done:** refresh-token collision, validation, pagination, roadmap-edit data loss, startup checks, Prisma CLI install bug, test-DB guard, lint at zero, frontend hook and type issues, lockfiles present.
- **Left:**
  - N1 Next.js `14.2.5` → `14.2.35`
  - N2 axios and frontend lockfile
  - N3 backend `npm audit fix` (non-breaking)
  - N11 remove unused frontend `zod`
  - N5 CI: Node 20, add `tsc`, add `npm audit` step
- **Acceptance:** both installs reproducible (`npm ci`), audit shows no critical and no non-breaking high advisories, lint, 108 tests and build green, CI green on GitHub.
- **Risk:** low. The Next patch is within 14.x. Pushing to `main` redeploys production, so confirm CI first.

## Phase 2 — Authentication and security

- **Done:** registration, login, logout, rotation with reuse detection, hashed refresh tokens, change-password API, role-based access with a 20 × 4 matrix test, inactive-account blocking, rate limits, headers, CORS, log redaction, duplicate-email prevention.
- **Left:**
  - A10 verify and remove any `Password1` demo accounts in Neon (**your input**)
  - F3 decide and implement the token-storage approach (recommended: httpOnly refresh cookie)
  - A9 email verification, only if you provide an email provider
- **Acceptance:** auth test suite updated and green; browser run of login, reload, expiry, logout; documented residual risks.

## Phase 3 — Profile and recommendations

- **Done:** profile create/edit with pre-fill, skills with proficiency, interests, level, hours, budget, location, bio; 60/25/15 explainable scoring; unscored list for users without a profile.
- **Left:**
  - Show profile-completion status on the dashboard
  - Check empty-result and incomplete-profile messages against the scoring output so no misleading score is shown
  - Test the budget values (D4) end to end
- **Acceptance:** a new user completes a profile and sees recommendations that match the stored data; tests for incomplete profiles and no-match cases.

## Phase 4 — Business ideas and roadmaps

- **Done:** listing, search, category, difficulty, sorting, details, bookmarking, roadmap start, step toggling, per-user progress, dashboard sync.
- **Left:**
  - N8 pagination controls on the ideas list
  - F5 admin idea form: skills, interests, roadmap steps, edit, publish toggle
  - Roadmap completion state shown clearly
- **Acceptance:** admin creates and publishes an idea with a roadmap; a learner finds it through recommendations, bookmarks it, starts it and completes it; progress isolated per user.

## Phase 5 — Resources and mentorship ✅

- **Delivered (`e91db1a`):**
  - B10 mentors see approved resources plus their own uploads; admins see all and filter by status; learners see approved only; every signed-in list carries `isComplete`.
  - B9 a rejected applicant can re-apply (the application returns to Pending); admins can suspend (approved mentors only) and reinstate; rejection and suspension require a reason that the mentor sees; the `MENTOR` role follows the status.
  - B7 only the learner or the mentor can see or change a session (anyone else gets 404); learners may only cancel; allowed moves are Requested → Confirmed/Cancelled and Confirmed → Completed/Cancelled; completion only after the start time; concurrent updates are guarded; the other side is notified. Questions must target an approved mentor, never yourself.
  - A12 `PATCH /auth/me` (name only) and `PATCH /notifications/read-all`; the notification list returns `unreadCount`.
  - F6, F7, F8 (part), F4b: new pages My mentorship, Notifications (with a header badge) and Account (name and password); ask a question and request a session from the mentor directory; the mentor dashboard manages sessions, answers open questions and uploads resources; admin mentor tabs with a reason box; admin content tabs with create and delete; learners can mark resources complete.
- **Session status names:** the database enum is `REQUESTED / SCHEDULED / COMPLETED / CANCELLED`; the UI shows `SCHEDULED` as "Confirmed". (The tracker text said `CONFIRMED`; renaming would have needed a data migration for no benefit.)
- **Evidence:** 137 backend tests (29 new, each rule mutation-checked), lint clean, `tsc` and `next lint` clean, 22-page production build, and a 34-check real-Chrome run with USER, MENTOR and ADMIN accounts and no console errors (`e2e/phase5-mentorship.mjs`).
- **Not in this phase (stays on the plan):** feedback form, report button and bookmark management (F8, Phases 6–7); audit-log and feedback views (Phase 6).
- **New finding:** N12, the per-IP rate limit is tight for shared networks (see the tracker).

## Phase 6 — Admin dashboard and management ✅

- **Delivered (`aa76455`):**
  - Overview figures are exact and defined in the code: accounts with a role breakdown and disabled count, approved / waiting / suspended mentors, published vs draft ideas, roadmaps started / in progress / completed with the completion rate (completed ÷ started) and average progress, pending content, open reports, feedback count and average rating. Every figure is tested against an independent database count, and the browser run compares each card with the API.
  - Audit trail: idea create / update / delete, roadmap create / update, resource create / review / delete, report review and user activate / deactivate now join the mentor review entries. Each entry carries actor, action, target and time. New page **Audit Log** with action, item type and date filters, paging, readable target names, and a "(since deleted)" name for items that no longer exist. The overview shows the latest entries.
  - New page **Feedback** (paged, rating filter, average rating) and a reworked **Reports** page (status tabs with counts, the reported item's name, start review, resolve or dismiss with an optional note kept on the report, paging).
  - **Users:** role filter, search, paging, joined date, confirmation before deactivating, and the signed-in admin's own row cannot be deactivated (N9).
  - So that these screens receive real data, people can now send feedback (`/feedback`, linked from the footer) and report a resource or a mentor. A report must point at something that exists, cannot be about yourself, and cannot be repeated while your earlier one is open.
- **Audit action names:** `ACTIVATE_USER`, `DEACTIVATE_USER`, `MENTOR_APPROVED / REJECTED / SUSPENDED`, `RESOURCE_CREATED / APPROVED / REJECTED / DELETED`, `IDEA_CREATED / UPDATED / DELETED`, `ROADMAP_CREATED / UPDATED`, `REPORT_IN_REVIEW / RESOLVED / DISMISSED`.
- **Reports about mentors** use the mentor profile id (the same id sessions and questions use).
- **Evidence:** 165 backend tests (28 new, six rules mutation-checked), lint clean, `tsc` and `next lint` clean, 24-page production build, a 20-check real-Chrome run of the admin screens (`e2e/phase6-admin.mjs`) and the Phase 5 run still 34/34.
- **Not in this phase:** the admin idea form with skills, interests and roadmap steps, and the pager on the public ideas list stay in Phase 4's remaining list (F5, N8). Bookmark management (F8) was finished in Phase 7.

## Phase 7 — UX and reliability ✅

- **Method:** `e2e/ux-audit.mjs` opens every page as visitor, learner, mentor and admin at 375 px and 1280 px (62 page views) and reports sideways scrolling, console errors, failed API calls, unnamed controls and fields, dead links, generic titles and tap targets under 32 px. The first run found the issues below; the final run reports none.
- **Delivered (`1156f7d`):**
  - **Bug found by the sweep:** an approved mentor opening `/mentors/apply` caused an endless request loop (N13, introduced in Phase 5). Fixed and covered by a check that fails if the loop returns.
  - **Phone layout:** admin pages no longer widen the page (the section links scroll sideways); the menu button is labelled and larger, shows its state, closes on Escape and when a link is used; tap targets raised to about 32 px or more.
  - **Idea and roadmap flow:** Save / Saved on the idea page, saved ideas removable from the dashboard (F8), "Open your roadmap" after starting, steps are labelled toggle buttons that cannot be double-sent, helpful pages when an idea or roadmap cannot be shown, prices in Indian format.
  - **Feedback and safety:** in-page confirmation instead of the browser dialog when deleting an idea, deleted and empty-list messages, error banners announced to screen readers, loading placeholders instead of bare "Loading…".
  - **Keyboard and titles:** skip-to-content link, labelled slider, selected state on skill and interest chips, a browser tab title per page.
- **Controls that did nothing:** none were found. The sweep checks every link and button for a destination or a name; the one nameless control it found (step markers shown to visitors) is now plain, non-interactive markup.
- **Evidence:** frontend `tsc` and `next lint` clean, production build, `e2e/phase7-ux.mjs` 17/17, `e2e/ux-audit.mjs` 62 page views with no findings, `e2e/phase5-mentorship.mjs` 34/34 and `e2e/phase6-admin.mjs` 20/20 re-run on the final build. No backend code changed (165 backend tests unchanged).
- **Not in this phase (stays on the plan):** the admin idea form with skills, interests and roadmap steps (F5) and the pager on the public ideas list (N8) from Phase 4; a "friendlier" wording pass on server-side error messages was limited to the pages touched (the shared `apiErrorMessage` already turns validation details and network failures into readable text).

## Phase 8 — Testing and hardening ✅

- **Delivered (`8d01290`):**
  - **Backend tests:** 165 → 351. New suites cover concurrency (12), pagination boundaries across every list (117), a security review (49: mass assignment, IDOR, privilege escalation, hostile input) and data integrity (7).
  - **Frontend tests:** 68 component and route-guard tests with Vitest; CI now runs them.
  - **Repeatable browser suite:** `npm run suite` in `e2e/` creates a throw-away database, builds and starts both apps, runs the five scripts (including the new 15-step learner journey) and cleans up.
  - **Bugs found and fixed** (N15–N21): lost progress updates, double-submit races, HTTP 500 on huge page numbers, unstable list order, saved-idea state lost in lists, a roadmap edit that would time out for big cohorts, a flaky test setup on macOS.
  - **N4:** backend on Zod 4.6.7. **N11:** unused frontend `zod` removed. **D3:** foreign keys with `SET NULL` for idea creator and resource uploader (`0738e9f`, a separate commit). **D4:** keep the string, the validator already enforces the values. **Indexes:** newest-first indexes on audit log, feedback and reports (measured 24 ms → 0.02 ms on 400,000 rows).
  - **Security review:** [SECURITY_REVIEW.md](SECURITY_REVIEW.md).
- **Acceptance met:** all tests green; security review recorded.
- **Not in this phase:** the dependency upgrades N1–N3 (Next, axios, backend `npm audit fix`), F3 token storage, A9 email verification, F5 and N8.

## Phase 9 — Deployment and release ✅

- **Delivered (`c68698f`):**
  - **Dependencies:** backend `npm audit` is at 0 (N3, including `bcrypt` 6); frontend on Next 14.2.35 and a refreshed lockfile (N1 narrowed, N2).
  - **CI:** Node 20, a type-check step and report-only audit steps (N5).
  - **Docker:** `.dockerignore`, Node 20 Alpine image running as a non-root user, migrate step documented (N6; image not built, no Docker available).
  - **API docs (B13):** all 57 routes documented, with `npm run docs:check` and a test so they cannot drift; `docs/API_REFERENCE.md` is generated from the OpenAPI file.
  - **Documentation (N10):** user guide, deployment guide, test report, security review, known limitations, refreshed README.
  - **Verification:** 356 backend tests, 68 frontend tests, five browser suites on the upgraded stack, then CI, Vercel, Render and the read-only smoke test (results in the Phase 9 report).
- **Needed your approval (N7 and N12 were done afterwards, in Phase 10):** N7 `npm ci` in `render.yaml` (redeploys production); N12 raising the rate limit on Render; A10 the read-only check for demo accounts on Neon; deleting the stray `entreskill-hub-*` Vercel projects.
- **Needs a decision, so not done:** F3 token storage; A9 email verification; the Next 16 / React 19 upgrade (N1); F5 admin idea form and N8 ideas pager (user-visible Phase 4 gaps).
- **Acceptance:** live frontend and API verified (read-only), CI green, documentation current.

---

## Phase 10 — Open items (added after the original plan) 🟡

The plan ended at Phase 9. This phase takes the leftover items that need no decision from you.

- **Delivered (`0e7df13`):**
  - **F5:** the admin idea form sets skills (with importance), interests and the roadmap steps, edits and publishes; drafts are listed for admins.
  - **N8:** Previous/Next on the public ideas list and the admin ideas list.
  - **Two regressions from the Zod 4 upgrade, found while building this (N22, N23):** signed-in users always got the personalised ranked list, and editing an idea reset its published state and deleted its skills and interests. Both fixed first in `c5cf393` and covered by tests that fail if they return.
  - **N1:** frontend on Next 16.5.3 (React 18 kept), 0 production vulnerabilities; linting moved to ESLint 9 because Next 16 removed `next lint`.
  - **N24, a bug found by that upgrade:** the design's fonts had never loaded on the live site (a misplaced `@import` that browsers ignore). They now load from the site itself, so the live typography changes to the intended one.
  - **N7 and N12 (approved by you):** Render builds with `npm ci`; the per-IP rate limit default is 600 per 15 minutes.
  - **Content-Security-Policy** on every frontend page (F3, partly): checked in the browser suite, which fails on any CSP error, plus a check that a script cannot call another site.
  - **Behaviour change to know about:** ideas created in the form are drafts until **Published** is ticked.
- **Still open:** see "Open decisions" below (A10, F3, A9, the stray Vercel projects).

---

## Open decisions for you

1. **A10:** do the Neon tables contain demo accounts? (Read-only SQL: `SELECT email, role FROM users;`) Delete any that should not exist.
2. **F3:** token storage. The Content-Security-Policy half is done. For the httpOnly cookie half, do you want the API and the site brought onto one domain (a Vercel rewrite or a custom domain) so the cookie works in every browser, or accept the current cookies and keep it documented?
3. **A9:** do you want email verification and password reset? They need an email provider and its credentials.
4. **Stray Vercel projects:** delete the seven unused `entreskill-hub-*` projects?
