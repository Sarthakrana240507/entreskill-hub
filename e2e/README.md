# Browser end-to-end checks

Real-Chrome runs of the main workflows. They **create accounts and write data**, so run them only against
a local backend that uses a throw-away database (never the deployed API or Neon).

## Run

One command builds and runs everything on a throw-away local database, then removes it:

```bash
cd e2e
npm install            # playwright-core only; needs Chrome (or set CHROME_PATH)
npm run suite          # all suites below, in order
E2E_SUITES="journey.mjs ux-audit.mjs" npm run suite   # only some (space separated)
```

`run-suite.sh` creates a local database `entreskill_e2e_<pid>`, applies the migrations, seeds it, starts the
backend on :5099 (with `RATE_LIMIT_MAX=100000`, because three simulated people share one IP and the default
is 600 requests per 15 minutes) and the production build of the frontend on :3099, runs the suites, then
stops those two servers and drops the database. It never reads `backend/.env`, so it cannot reach Neon.
It needs a local PostgreSQL (`createdb` / `dropdb` / `psql` on the path) and refuses to start if the ports are busy.

To run one script by hand against servers you started yourself, use `npm run phase5` / `phase6` / `phase7` /
`journey` / `phase10` / `audit` (they expect the API on :5099 and the web app on :3099; override with `E2E_API`, `E2E_WEB`).
**These write data, so never point them at the deployed API or Neon.**

Optional environment: `E2E_WEB`, `E2E_API`, `CHROME_PATH`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_SUITES`.

## Checks

| Script | Covers |
|---|---|
| `phase5-mentorship.mjs` | Mentor application, rejection with reason, re-apply, approval, questions, session booking and transitions, notifications, resource upload and approval, completion, account changes, suspension and reinstatement, role guards (34 checks) |
| `phase6-admin.mjs` | Feedback and report filing, overview figures against the API, report moderation (review, resolve with note, dismiss), feedback list and filter, user role filter / search / paging / confirmed deactivation, audit log filters and "since deleted" names, role guards (20 checks; two are skipped on a database with fewer than 21 users or no listed mentor) |
| `phase7-ux.mjs` | Delete confirmation for ideas, Save / Saved idea button and Remove on the dashboard, Indian-format prices, Start roadmap then "Open your roadmap", step buttons with a pressed state, helpful roadmap and idea error pages, no request loop on `/mentors/apply` for an approved mentor, skip link, per-page titles, phone menu (labels, Escape, closes on navigation), admin pages fit a phone (17 checks; the 404 console line is the deliberate title check) |
| `journey.mjs` | The 15-step learner journey in one run: landing page, browsing and filtering ideas, an idea page (Indian prices, read-only roadmap), the login redirect when saving as a visitor, registration and profile setup, matched ideas with scores, saving one (still saved after a reload), starting its roadmap, ticking a step (progress survives a reload), the dashboard, completing a resource, asking a mentor a question, requesting a session, My mentorship and notifications, renaming the account then logging out and back in (15 checks) |
| `phase10-admin-ideas.mjs` | The admin idea form end to end: create a draft with a skill, an interest and two roadmap steps; drafts hidden from visitors; edit, rename and reorder steps without losing skills or interests; Publish and Unpublish; Delete with confirmation; Previous/Next on the public ideas list (22 results, two pages, search resets to page 1) and on the admin list, and the Content-Security-Policy: it is sent, the API works under it, and a script cannot call another site (12 checks) |
| `ux-audit.mjs` | Read-only sweep: every page as visitor, learner, mentor and admin at 375 px and 1280 px (62 page views). Reports sideways scrolling, console errors, failed API calls on load, controls and form fields without names, links that go nowhere, generic page titles, one `<h1>` per page, and tap targets under 32 px on phones. Exits 1 on any finding (`--report` always exits 0). Needs the demo accounts from `npm run seed` |
