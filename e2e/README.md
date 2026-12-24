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
npm run phase5   # or: npm run phase6, npm run all
```

`RATE_LIMIT_MAX=5000` is only for the run: three simulated people share one IP and the default is 200
requests per 15 minutes per IP.

Optional environment: `E2E_WEB`, `E2E_API`, `CHROME_PATH`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`.

## Checks

| Script | Covers |
|---|---|
| `phase5-mentorship.mjs` | Mentor application, rejection with reason, re-apply, approval, questions, session booking and transitions, notifications, resource upload and approval, completion, account changes, suspension and reinstatement, role guards (34 checks) |
| `phase6-admin.mjs` | Feedback and report filing, overview figures against the API, report moderation (review, resolve with note, dismiss), feedback list and filter, user role filter / search / paging / confirmed deactivation, audit log filters and "since deleted" names, role guards (20 checks; two are skipped on a database with fewer than 21 users or no listed mentor) |
