# Browser end-to-end checks

Real-Chrome runs of the main workflows. They **create accounts and write data**, so run them only against
a local backend that uses a throw-away database (never the deployed API or Neon).

## Run

```bash
# 1. Backend on a local test database (seeded: `npm run seed` gives admin@entreskillhub.com / Password1)
cd backend
NODE_ENV=development PORT=5099 CORS_ORIGIN=http://localhost:3099 RATE_LIMIT_MAX=5000 \
  DATABASE_URL=<local test database url> JWT_ACCESS_SECRET=<32+ chars> JWT_REFRESH_SECRET=<32+ chars> \
  node src/server.js

# 2. Frontend built against that backend
cd frontend
NEXT_PUBLIC_API_URL=http://localhost:5099/api/v1 npm run build && npx next start -p 3099

# 3. The checks (needs Chrome; playwright-core is only used here)
cd e2e
npm install
npm run phase5   # or: phase6, phase7, audit, all
```

`RATE_LIMIT_MAX=5000` is only for the run: three simulated people share one IP and the default is 200
requests per 15 minutes per IP.

Optional environment: `E2E_WEB`, `E2E_API`, `CHROME_PATH`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`.

## Checks

| Script | Covers |
|---|---|
| `phase5-mentorship.mjs` | Mentor application, rejection with reason, re-apply, approval, questions, session booking and transitions, notifications, resource upload and approval, completion, account changes, suspension and reinstatement, role guards (34 checks) |
| `phase6-admin.mjs` | Feedback and report filing, overview figures against the API, report moderation (review, resolve with note, dismiss), feedback list and filter, user role filter / search / paging / confirmed deactivation, audit log filters and "since deleted" names, role guards (20 checks; two are skipped on a database with fewer than 21 users or no listed mentor) |
| `phase7-ux.mjs` | Delete confirmation for ideas, Save / Saved idea button and Remove on the dashboard, Indian-format prices, Start roadmap then "Open your roadmap", step buttons with a pressed state, helpful roadmap and idea error pages, no request loop on `/mentors/apply` for an approved mentor, skip link, per-page titles, phone menu (labels, Escape, closes on navigation), admin pages fit a phone (17 checks; the 404 console line is the deliberate title check) |
| `ux-audit.mjs` | Read-only sweep: every page as visitor, learner, mentor and admin at 375 px and 1280 px (62 page views). Reports sideways scrolling, console errors, failed API calls on load, controls and form fields without names, links that go nowhere, generic page titles, one `<h1>` per page, and tap targets under 32 px on phones. Exits 1 on any finding (`--report` always exits 0). Needs the demo accounts from `npm run seed` |
