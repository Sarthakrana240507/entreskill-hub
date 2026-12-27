# EntreSkill Hub — Deployment guide

| Part | Where | How it deploys |
|---|---|---|
| Frontend | Vercel project `frontend` (Root Directory `frontend`) | Automatic on every push to `main` |
| Backend API | Render web service `entreskill-hub-api` (`render.yaml`) | Automatic on every push to `main`; the build runs `npm ci`, `prisma generate` and `prisma migrate deploy` |
| Database | Neon PostgreSQL | Schema changes arrive only through Prisma migrations |
| CI | GitHub Actions (`.github/workflows/ci.yml`) | Backend: lint, migrate, seed, tests with coverage. Frontend: lint, tests, build, type check. Both on Node 20, plus a report-only `npm audit` |

**A push to `main` is a production deploy.** Wait for CI to pass before pushing anything that matters, and read the section on migrations below before pushing a migration.

## Configuration (names only; never commit values)

Backend (Render environment): `NODE_ENV=production`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (each at least 32 random characters, different from each other), `CORS_ORIGIN` (the frontend URL; comma-separate several), optional `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `AUTH_LOGIN_MAX`, `AUTH_REGISTER_MAX`, `TRUST_PROXY` (default 1 behind Render), `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY`, `ENABLE_API_DOCS` (Swagger is off in production unless `true`). See `backend/.env.example`.

Frontend (Vercel project settings): needs Node 20.9 or newer (Next 16). The build downloads the three fonts from Google once, then serves them from the site. `NEXT_PUBLIC_API_URL` = the backend URL ending in `/api/v1`. It is baked in at build time, so changing it needs a redeploy.

## First-time setup

1. **Database:** create a PostgreSQL database (Neon, Supabase, Render) and note its connection string.
2. **Backend:** create the Render service from `render.yaml` (or any Node 20 host or the Dockerfile), set the variables above. The first deploy applies every migration.
3. **Catalogue and first admin:** run the seed once against the new database from a trusted machine: `cd backend && DATABASE_URL=<url> SEED_ADMIN_EMAIL=<you> SEED_ADMIN_PASSWORD=<at least 12 characters> NODE_ENV=production npm run seed`. In production the seed loads skills, interests, ideas and roadmaps only; the documented demo accounts are **not** created unless `ALLOW_DEMO_SEED=true` (never set that on a real deployment).
4. **Frontend:** import the repository into Vercel with Root Directory `frontend` and set `NEXT_PUBLIC_API_URL`.
5. Set `CORS_ORIGIN` on the backend to the frontend's URL and redeploy it.

## Releasing a change

1. Run the checks locally: `cd backend && npm test`, `cd frontend && npm test && npm run build`, and (optional, needs local PostgreSQL and Chrome) `cd e2e && npm run suite`.
2. Push to `main`; wait for **CI green**, then for Vercel and Render to finish.
3. **Smoke test** (read-only, safe on production):
   ```bash
   curl https://entreskill-hub-api-mqlt.onrender.com/health          # {"status":"ok",...}
   curl https://entreskill-hub-api-mqlt.onrender.com/health/ready    # {"status":"ready","database":"up",...}
   curl "https://entreskill-hub-api-mqlt.onrender.com/api/v1/ideas?limit=1"   # a list with one idea
   ```
   and open the frontend home page, `/ideas` and `/mentors`. The Render free plan sleeps when idle: the first request after a quiet spell can take about a minute.
4. Writing tests (register, login, create) belong on a local database only, never on production.

## Database migrations

- Migrations are additive SQL files in `backend/prisma/migrations`. Render applies pending ones on every deploy, **before** the new code starts. A migration therefore changes the live database as soon as it reaches `main`.
- Write one with `npx prisma migrate dev --name <what>` against a **local** database, test it on a copy that contains awkward rows (for example orphans), run the whole suite, and review the SQL before committing.
- A failed migration fails the deploy and the previous version keeps serving. Fix forward with a new migration; do not edit one that has been applied anywhere.
- Rolling back application code does not roll back the database. Keep migrations backwards compatible with the previous release (add before you use, remove only after nothing uses it).

## Docker (optional)

```bash
docker build -t entreskill-hub-api backend
docker run --rm -e DATABASE_URL=... entreskill-hub-api npx prisma migrate deploy   # once per release
docker run -p 5000:5000 --env-file backend/.env entreskill-hub-api
```
The image is Node 20 on Alpine, runs as the unprivileged `node` user and has a health check on `/health`. `backend/.dockerignore` keeps `.env`, `node_modules` and tests out of the build. It does not migrate on start. *The Dockerfile was reviewed and its install and boot steps rehearsed, but `docker build` itself has not been run in this repository's environment (Docker is not installed there).*

## Troubleshooting

- **Browser shows a network or CORS error:** `CORS_ORIGIN` on the backend must equal the frontend origin exactly (scheme and host, no trailing slash).
- **HTTP 429 for ordinary use:** the limit (600 requests per 15 minutes by default) is per IP, so one large classroom or office network shares it. Raise `RATE_LIMIT_MAX` on the backend. If it is set in the Render dashboard, that value wins over the default.
- **Everyone is signed out after a deploy:** `JWT_*_SECRET` changed. Keep them stable.
- **Migration fails on deploy:** read the Render build log; the previous version keeps running.
