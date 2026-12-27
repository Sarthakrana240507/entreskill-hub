# EntreSkill Hub — Test report

Results of the final verification (Phase 9). Every number below was produced by running the command next to it. Earlier results per phase are in [BUG_TRACKER.md](BUG_TRACKER.md).

## Summary

| Layer | Command | Result |
|---|---|---|
| Backend: unit, integration, security, concurrency, pagination, data integrity, API docs | `cd backend && npm test -- --coverage` | **17 suites, 370 tests passed.** Statements 95.73 %, branches 82.09 %, functions 95.75 %, lines 97.08 % |
| Backend: lint | `cd backend && npm run lint` | clean |
| Backend: API docs match the routes | `cd backend && npm run docs:check` | 57 routes registered, 57 documented, no gaps |
| Frontend: component and route-guard tests | `cd frontend && npm test` | **12 files, 99 tests passed** |
| Frontend: types, lint, production build | `npx tsc --noEmit`, `npm run lint`, `npm run build` | all clean |
| Browser (real Chrome, throw-away local database) | `cd e2e && npm run suite` | see below |
| Dependencies | `npm audit` | backend: 0 vulnerabilities. Frontend: only `next` 14.x and the `postcss` copy inside it remain (see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)) |
| CI | GitHub Actions on Node 20 | green on the release commit |

## Backend suites (`backend/src/__tests__`)

| Suite | What it proves |
|---|---|
| `auth.integration`, `token`, `phase1.regression`, `phase2.security`, `phase2.ratelimit` | Registration and login, token rotation and reuse refusal, refresh expiry, the role guard, rate limits, regressions from the first stabilisation |
| `ideas.integration`, `recommendationEngine` | Catalogue, filters, bookmarks, the explainable scoring formula |
| `phase5.mentorship`, `phase6.admin` | Mentor applications and review, questions, sessions and their rules, resources and moderation, admin dashboard, reports, feedback, audit log |
| `userJourney.e2e` | A learner from registration to progress, through the API |
| `phase8.security` (49) | Mass assignment, IDOR, privilege escalation (forged, unsigned and expired tokens; suspended accounts), hostile bodies on every write route, hostile path ids |
| `phase8.concurrency` (13) | Simultaneous and repeated requests: lost progress updates, double clicks, duplicate registration, refresh-token reuse, first-answer-wins, approve versus reject |
| `phase8.pagination` (117) | Every list at its boundaries: bad and absurd `page`/`limit`, last and past-last page, every page visited once, search strings |
| `phase8.data` (7) | Saved flags in lists, set-based roadmap recalculation for many learners, the owner foreign keys |
| `phase10.ideaAdmin` (11) | Editing an idea changes only the fields sent (regression test for the Zod 4 defaults bug), publishing and unpublishing, admin-only draft listing, personalised ranking only on request |
| `phase10.config` (3) | The per-IP rate limit default (600) and that the environment variable still overrides it |
| `apiDocs` (5) | The OpenAPI file matches the registered routes, and `docs/API_REFERENCE.md` is current |

Tests run only against a local database whose name contains `test` (`backend/jest.setup.js` refuses anything else). Shared server per test file avoids port collisions on macOS; the suite ran 20 times in a row without a failure after that fix.

## Browser suite (`e2e/`)

`npm run suite` creates a throw-away database, builds the app, runs the scripts and removes everything. Results of the final run are listed in the Phase 9 section of [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

| Script | Checks |
|---|---|
| `phase5-mentorship.mjs` | 34 |
| `phase6-admin.mjs` | 20 (2 not applicable to a small database) |
| `phase7-ux.mjs` | 17 |
| `journey.mjs` | the 15-step learner journey |
| `phase10-admin-ideas.mjs` | 12: the admin builds, edits, publishes, unpublishes and deletes an idea in the form; the pager on the public and admin lists; the Content-Security-Policy is sent and blocks a request to another site |
| `ux-audit.mjs` | 62 page views (4 roles × 2 widths), zero findings required |

## Mutation checks

For the security, route-guard, API-docs and roadmap-recalculation tests, a protection was removed on purpose and the matching test was confirmed to fail, then restored. A test that cannot fail was treated as a defect and strengthened.

## Not covered

- The deployed site is smoke-tested with read-only requests only; no write tests run against production.
- `docker build` (Docker is not installed on the development machine).
- Load and performance testing beyond the query-plan measurement in Phase 8 (24 ms to 0.02 ms for the first audit-log page on 400,000 rows).
- Screen-reader and visual-regression testing; accessibility is covered by the automated sweep (control and field names, page titles, tap targets) and by browser checks of the skip link and the phone menu's keyboard behaviour.
