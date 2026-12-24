# EntreSkill Hub — Development Roadmap

Plan for taking the existing application to production quality, using the Phase 0–9 structure. Updated 2026-12-24 at commit `e91db1a`.

**Rules for every phase:** modify the existing project only; keep the current design and CSS; reuse existing components; never force-push; never commit secrets; never write to the live Neon database or redeploy by hand without approval; push each phase only after lint, tests and build pass; stop and report if blocked.

**Already delivered before this plan** (earlier sessions, numbered differently): backend stabilisation, authentication hardening, frontend session and UI repair, and browser-verified integration of the main workflows. Each phase below therefore lists what is **already done** and what is **left**. Issue IDs refer to [BUG_TRACKER.md](BUG_TRACKER.md).

| Phase | Name | Status |
|---|---|---|
| 0 | Repository audit and baseline | ✅ This commit |
| 1 | Stabilisation and dependency fixes | 🟡 Mostly done; dependency/CI work left |
| 2 | Authentication and security | 🟡 Mostly done; 3 items left |
| 3 | Profile and recommendations | 🟡 Working; verification and polish left |
| 4 | Business ideas and roadmaps | 🟡 Working; pagination and admin idea form left |
| 5 | Resources and mentorship | ✅ Delivered in `e91db1a` |
| 6 | Admin dashboard and management | 🟡 Core done; audit log, feedback, idea editing left |
| 7 | UX and reliability | ⬜ Not started |
| 8 | Testing and hardening | 🟡 Backend suite done; frontend and E2E left |
| 9 | Deployment and final release | ⬜ Not started |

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

## Phase 6 — Admin dashboard and management

- **Done:** overview counters, user list, search, activate/deactivate (self-protection on the server), mentor review, pending resources, report resolution, audit log writes.
- **Left:**
  - Audit-log view and feedback view
  - N9 disable self-deactivate
  - Role filter and pagination on admin users
  - Roadmap statistics and completion rate on the overview (check against the API data)
- **Acceptance:** every admin screen backed by real data; non-admins blocked; audit entries carry actor, action, target and time.

## Phase 7 — UX and reliability

- **Left:** loading skeletons and empty states where missing, success feedback, confirmation before destructive actions, duplicate-submit prevention, mobile navigation check, keyboard and focus review, date and currency formatting, friendlier API error messages. Remove or wire any control that does nothing.
- **Constraint:** same palette, fonts, spacing and components; no redesign.
- **Acceptance:** every page reviewed at mobile and desktop widths, with no dead buttons.

## Phase 8 — Testing and hardening

- **Done:** 108 backend tests (unit, integration, authorization matrix, validation, rate limits, user journey).
- **Left:**
  - Commit the earlier browser checks as a repeatable E2E suite covering the 15-step journey
  - Frontend component and route-guard tests
  - Concurrency and pagination-boundary tests
  - N4 decide on Zod 4 for the backend or document the risk
  - D3 additive FK migration, after checking existing data
  - Query review for N+1 and index coverage
- **Acceptance:** all tests green; security review (IDOR, privilege escalation, mass assignment) recorded.

## Phase 9 — Deployment and release

- **Left:**
  - Smoke test the live site after each push, with approval for any write against Neon
  - N6 `.dockerignore` and Node 20 image
  - N7 `npm ci` on Render (**redeploys production, needs your approval**)
  - N10 and B13 refresh documentation and the OpenAPI gap
  - Final README, test report, security summary, known limitations
- **Acceptance:** live frontend and API verified, CI green, documentation current.

---

## Open decisions for you

1. **A10:** do the Neon tables contain demo accounts? (Read-only SQL: `SELECT email, role FROM users;`)
2. **F3:** token storage. Move the refresh token to an httpOnly cookie (recommended), or accept the current cookies and document it?
3. **A9:** do you want email verification? It needs an email provider and its credentials.
4. **Zod 4 (N4):** migrate the backend, or keep Zod 3 and document the risk?
5. **Pace:** continue straight through the phases, or pause for your review after each push? Each push to `main` redeploys the live site.
