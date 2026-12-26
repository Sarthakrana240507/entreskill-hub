# EntreSkill Hub — API reference

> Generated from `backend/src/docs/paths.yaml` by `npm run docs:generate` (in `backend/`). Do not edit by hand: a test fails when this file is out of date.
> The interactive version is Swagger UI at `/api-docs` on a local backend (it is off in production unless `ENABLE_API_DOCS=true`).

## Conventions

- **Base URL:** `/api/v1` (live: `https://entreskill-hub-api-mqlt.onrender.com/api/v1`).
- **Success:** `{ "success": true, "data": { ... } }`. **Failure:** `{ "success": false, "error": { "code", "message", "details?" } }` with `VALIDATION_ERROR` (422), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409) or `RATE_LIMITED` (429).
- **Authentication:** `Authorization: Bearer <access token>` (valid 15 minutes). Obtain a pair from `POST /auth/login` or `/auth/register`; renew with `POST /auth/refresh` (the refresh token is single use and rotates; reusing an old one is refused). Role and active status are re-read from the database on every request.
- **Pagination:** list endpoints take `page` (1 to 1,000,000, default 1) and `limit` (1 to 100; defaults vary) and return `pagination: { page, limit, total, totalPages }`. Order is stable (newest first, then id).
- **Rate limits (per IP):** 200 requests / 15 min overall, 10 failed logins / 15 min, 20 registrations / hour (`429`).
- **Request bodies:** JSON, at most 1 MB. Unknown fields are ignored; fields the server owns (`role`, `status`, `userId`, ...) cannot be set by the client.

The "Access" column says who may call the route: **Public** (no token needed), **Signed in**, or the role named in the summary (checked by the server).

## Auth

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| POST | `/auth/register` | Register a new learner account (always a USER; a mentor applies afterwards through /mentors/apply) | Public | – | 201, 409 |
| POST | `/auth/login` | Log in and receive an access + refresh token pair | Public | – | 200, 401 |
| POST | `/auth/refresh` | Exchange a refresh token for a new access/refresh token pair | Public | – | 200, 401 |
| POST | `/auth/logout` | Revoke a refresh token | Public | – | 200 |
| GET | `/auth/me` | Get the current authenticated user's profile | Signed in | – | 200, 401 |
| PATCH | `/auth/me` | Change the caller's display name | Signed in | – | 200, 401, 422 |
| PATCH | `/auth/change-password` | Change the caller's password; every refresh token is revoked, so the caller must sign in again | Signed in | – | 200, 400, 401, 422 |

## Profile

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| GET | `/profile/skills` | List the global skill catalogue | Public | – | 200 |
| GET | `/profile/interests` | List the global interest catalogue | Public | – | 200 |
| GET | `/profile/me` | Get the caller's skill/interest profile | Signed in | – | 200 |
| PUT | `/profile/me` | Create or update the caller's skill/interest profile | Signed in | – | 200 |

## Business Ideas

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| GET | `/ideas` | List business ideas (filterable, paginated). Pass recommended=true while authenticated for a personalized, ranked list. | Public | `recommended`, `category`, `difficulty`, `search`, `includeDrafts`, `page`, `limit` | 200 |
| POST | `/ideas` | Create a business idea (Admin only) | Admin | – | 201, 403 |
| GET | `/ideas/{id}` | Get a single business idea, with roadmap and approved resources | Public | – | 200, 404 |
| PATCH | `/ideas/{id}` | Update a business idea (Admin only) | Admin | – | 200 |
| DELETE | `/ideas/{id}` | Delete a business idea (Admin only) | Admin | – | 200 |
| POST | `/ideas/{id}/bookmark` | Toggle bookmark on a business idea for the caller | Signed in | – | 200, 201 |
| GET | `/ideas/bookmarks/mine` | List the caller's bookmarked ideas | Signed in | – | 200 |

## Roadmaps

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| POST | `/ideas/{ideaId}/roadmap` | Create the roadmap template for a business idea (Admin only) | Admin | – | 201 |
| GET | `/roadmaps/{roadmapId}` | Get a roadmap template with its ordered steps | Public | – | 200 |
| PATCH | `/roadmaps/{roadmapId}` | Update a roadmap template (Admin only) | Admin | – | 200 |
| POST | `/roadmaps/{roadmapId}/start` | Start following a roadmap (creates per-user progress rows) | Signed in | – | 200 |
| GET | `/roadmaps/progress/mine` | Progress Tracking Dashboard data — all roadmaps the caller has started | Signed in | – | 200 |
| PATCH | `/roadmaps/progress/{userRoadmapId}/steps/{stepId}` | Mark a roadmap step complete/incomplete; recalculates overall % automatically | Signed in | – | 200 |

## Learning Resources

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| GET | `/resources` | List learning resources (videos, articles, checklists) | Public | `type`, `businessIdeaId` | 200 |
| POST | `/resources` | Upload a learning resource (Mentor or Admin) | Mentor or Admin | – | 201 |
| PATCH | `/resources/{id}/review` | Approve or reject a pending resource (Admin only) | Admin | – | 200 |
| POST | `/resources/{id}/complete` | Mark a resource as completed for the caller's learning dashboard | Signed in | – | 200 |
| DELETE | `/resources/{id}` | Delete a resource (the uploader, or an admin) | Signed in | – | 200, 403, 404 |
| GET | `/resources/mine/uploaded` | The caller's own uploads in every status (Mentor or Admin) | Mentor or Admin | – | 200, 403 |

## Mentors

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| GET | `/mentors` | Public mentor directory (approved mentors only) | Public | – | 200 |
| POST | `/mentors/apply` | Submit a mentor application (goes to PENDING for admin review) | Signed in | – | 201 |
| PATCH | `/mentors/{id}/review` | Approve or reject a mentor application (Admin only) | Admin | – | 200 |
| GET | `/mentors/me/mentees` | Mentor dashboard — mentee engagement (questions, sessions) (Mentor only) | Mentor | – | 200 |
| GET | `/mentors/{id}` | One approved mentor's public profile | Public | – | 200, 404 |
| GET | `/mentors/me/application` | The caller's own mentor application, with its status and any rejection reason | Signed in | – | 200, 401 |
| GET | `/mentors/applications` | Mentor applications by status (Admin only) | Admin | `status` | 200, 403 |
| GET | `/mentors/applications/pending` | Pending mentor applications (Admin only; the same as status=PENDING) | Admin | – | 200, 403 |

## Q&A

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| POST | `/questions` | Ask a question, optionally directed at a specific mentor | Signed in | – | 201 |
| PATCH | `/questions/{id}/answer` | An approved mentor answers a question addressed to them or to nobody in particular; the first answer is final (409 afterwards) (Mentor only) | Mentor | – | 200 |

## Mentorship Sessions

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| POST | `/sessions` | Request a 1:1 mentorship session | Signed in | – | 201 |
| PATCH | `/sessions/{id}` | The mentor confirms, completes or cancels a session; the learner who requested it can only cancel (Mentor or requester) | Mentor or requester | – | 200 |
| GET | `/sessions/mine` | Sessions the caller requested, and for a mentor the sessions requested with them | Signed in | – | 200, 401 |

## Admin

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| GET | `/admin/dashboard` | Platform-wide KPI summary (Admin only) | Admin | – | 200 |
| GET | `/admin/users` | List/search all users (Admin only) | Admin | – | 200 |
| PATCH | `/admin/users/{id}/status` | Activate or deactivate a user account (Admin only) | Admin | – | 200 |
| GET | `/admin/reports` | List moderation reports (Admin only) | Admin | – | 200 |
| GET | `/admin/resources/pending` | Resources waiting for review (Admin only) | Admin | – | 200, 403 |
| PATCH | `/admin/reports/{id}` | Move a report to IN_REVIEW, RESOLVED or DISMISSED, with an optional note (Admin only) | Admin | – | 200, 404 |
| GET | `/admin/audit-logs` | Newest-first record of admin actions (Admin only) | Admin | `page`, `limit`, `action`, `targetType`, `from`, `to` | 200, 422 |
| GET | `/admin/feedback` | Platform feedback, newest first (Admin only) | Admin | `page`, `limit`, `rating` | 200 |

## Feedback

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| POST | `/feedback` | Submit platform feedback | Signed in | – | 201 |
| POST | `/reports` | Report a user, mentor, resource, or question for moderation | Signed in | – | 201 |

## Notifications

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| GET | `/notifications/mine` | List the caller's notifications | Signed in | – | 200 |
| PATCH | `/notifications/read-all` | Mark all of the caller's notifications read | Signed in | – | 200 |
| PATCH | `/notifications/{id}/read` | Mark one of the caller's notifications read | Signed in | – | 200, 404 |

## Questions

| Method | Path | What it does | Access | Query parameters | Responses |
|---|---|---|---|---|---|
| GET | `/questions/mine` | Questions the caller asked, and for a mentor the questions addressed to them | Signed in | – | 200, 401 |
