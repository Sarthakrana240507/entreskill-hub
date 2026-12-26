#!/usr/bin/env bash
# One command for every browser check: `npm run suite` (from e2e/).
#
# It creates a throw-away LOCAL database, applies the migrations, seeds the catalogue and demo accounts, starts a
# local API and a production build of the web app against it, runs every suite, and removes everything again.
# It never reads backend/.env and never touches a hosted database: DATABASE_URL is always set explicitly below.
#
# Needs: PostgreSQL running locally (createdb/dropdb on PATH), Google Chrome, and `npm install` done in backend/,
# frontend/ and e2e/. Optional: E2E_DB_USER (default: your login name), E2E_SUITES="phase5-mentorship.mjs ..."
# to run only some suites, CHROME_PATH.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB_USER="${E2E_DB_USER:-$(whoami)}"
DB_NAME="entreskill_e2e_$$"
DB_URL="postgresql://${DB_USER}@localhost:5432/${DB_NAME}?schema=public"
API_PORT=5099
WEB_PORT=3099
API_PID=""
WEB_PID=""
SUITES="${E2E_SUITES:-phase5-mentorship.mjs phase6-admin.mjs phase7-ux.mjs journey.mjs phase10-admin-ideas.mjs ux-audit.mjs}"

in_use() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
for p in "$API_PORT" "$WEB_PORT"; do
  if in_use "$p"; then echo "Port $p is already in use. Stop whatever is using it and try again." >&2; exit 1; fi
done

cleanup() {
  status=$?
  [ -n "$WEB_PID" ] && kill "$WEB_PID" 2>/dev/null || true
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  # next start spawns a child; the port is the reliable handle for what we started
  for p in "$WEB_PORT" "$API_PORT"; do
    pid="$(lsof -nP -tiTCP:"$p" -sTCP:LISTEN 2>/dev/null || true)"
    [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  done
  sleep 1
  dropdb --if-exists "$DB_NAME" >/dev/null 2>&1 || true
  echo "Removed database $DB_NAME."
  exit "$status"
}
trap cleanup EXIT INT TERM

echo "Creating database $DB_NAME ..."
createdb "$DB_NAME"

export DATABASE_URL="$DB_URL"
export JWT_ACCESS_SECRET="$(openssl rand -hex 24)"
export JWT_REFRESH_SECRET="$(openssl rand -hex 24)"

echo "Applying migrations and seeding ..."
( cd "$ROOT/backend" && npx prisma migrate deploy >/dev/null && npm run seed >/dev/null )

echo "Starting the API on :$API_PORT ..."
( cd "$ROOT/backend" && NODE_ENV=development PORT="$API_PORT" RATE_LIMIT_MAX=100000 CORS_ORIGIN="http://localhost:$WEB_PORT" exec node src/server.js >/tmp/entreskill-e2e-api.log 2>&1 ) &
API_PID=$!

echo "Building the web app against it ..."
( cd "$ROOT/frontend" && NEXT_PUBLIC_API_URL="http://localhost:$API_PORT/api/v1" npx next build >/tmp/entreskill-e2e-build.log 2>&1 ) || { tail -20 /tmp/entreskill-e2e-build.log; exit 1; }
( cd "$ROOT/frontend" && exec npx next start -p "$WEB_PORT" >/tmp/entreskill-e2e-web.log 2>&1 ) &
WEB_PID=$!

for i in $(seq 1 60); do
  if curl -sf "http://localhost:$API_PORT/health/ready" >/dev/null && curl -sf -o /dev/null "http://localhost:$WEB_PORT/"; then break; fi
  sleep 1
  if [ "$i" = 60 ]; then echo "The servers did not start. See /tmp/entreskill-e2e-*.log" >&2; exit 1; fi
done

export E2E_WEB="http://localhost:$WEB_PORT" E2E_API="http://localhost:$API_PORT/api/v1"
cd "$ROOT/e2e"
failed=0
for suite in $SUITES; do
  echo
  echo "=== $suite"
  node "$suite" || failed=$((failed + 1))
done

echo
if [ "$failed" -gt 0 ]; then echo "$failed suite(s) failed."; exit 1; fi
echo "All browser suites passed."
