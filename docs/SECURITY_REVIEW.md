# EntreSkill Hub — Security Review (Phase 8)

- **Date:** 2026-12-24
- **Scope:** the Express API (`backend/src`) and the way the Next.js app calls it. Reviewed against a local copy of the database; nothing was tested against the deployed API or Neon.
- **Method:** code review of every route's middleware chain, then an automated test suite that attacks each control. The suite is `backend/src/__tests__/phase8.security.test.js` (49 tests), with the existing authorization matrix (`authorization.test.js`) and validation tests. Several controls were **mutation-checked**: the protection was removed on purpose, and the test that should notice was confirmed to fail, then the code was restored.

## Result

No way was found for one user to read, change or delete another user's data, to gain a higher role, or to write fields they should not control. The problems found were about data integrity and robustness (races, huge page numbers, unstable ordering) and are listed under "Found and fixed". They are not authorization holes.

## Controls checked

| Area | What was attacked | Result |
|---|---|---|
| **IDOR** (acting on someone else's record by id) | Another learner's roadmap progress and step ticks, bookmarks, questions, session requests, notifications, mentor-profile edits, resource edits and deletes, draft ideas | Refused with 403 or 404 in every case. Drafts are invisible to non-admins, including through the bookmark route |
| **Privilege escalation** | A learner or mentor calling admin routes; a learner calling mentor routes; `role` in the register, profile and update bodies; forged, unsigned (`alg: none`), expired and wrong-secret JWTs; a token whose account was since suspended or demoted | All refused (401 for bad tokens). The role and active flag are re-read from the database on every request, so a forged `ADMIN` claim in a valid token is ignored and a suspended mentor loses access immediately and regains it when reinstated |
| **Mass assignment** | Extra fields (`role`, `isActive`, `status`, `uploadedById`, `createdById`, `userId`, `id`, `createdAt`, `progressPct`, `passwordHash`) on every create and update route | Ignored or rejected: Zod schemas drop unknown keys and controllers copy only named fields. A resource's `status` changes only through the moderation routes |
| **Input handling** | Every write route sent: no body, `{}`, `[]`, `null`, a bare string, a 5,000-character value, nulls and wrong types in every field, and prototype keys (`__proto__`, `constructor.prototype`). Separately, the list endpoints' `search` parameter with quotes, `%`, `_`, backslashes and SQL fragments | Always a 2xx–4xx response, never 500. Prisma parameterises every query, so search text is treated as text |
| **Path parameters** | Ids that are not UUIDs or are hostile strings | 4xx, never 500 |
| **Authentication** | Refresh-token reuse after rotation; duplicate registration at the same instant | A reused refresh token is refused; exactly one concurrent registration succeeds |
| **Rate limiting** | Global, login and register limiters | Covered by the earlier rate-limit tests; limiters are in memory (see accepted risks) |

## Found and fixed in this phase

| # | Finding | Fix |
|---|---|---|
| 1 | **Lost update on roadmap progress.** Ticking several steps at once could leave the stored percentage lower than the real one, because each request counted only its own uncommitted change | The recalculation now locks the learner's roadmap row (`SELECT … FOR UPDATE`) inside its transaction |
| 2 | **Start roadmap, save idea and answer question were not safe against double submission.** Concurrent calls returned 409/404 or let several mentors' answers overwrite each other | Start and bookmark are idempotent (a second concurrent call gets the existing record); an answer is claimed with one conditional update, so the first answer is final and later ones get 409 |
| 3 | **Huge `page` values caused HTTP 500 on every list** (the offset overflowed the database integer) | `page` is capped at 1,000,000 in every list schema; arrays in bodies are capped at 200 entries |
| 4 | **Unstable list order.** Items with equal sort keys could repeat or vanish across pages (the mentor directory returned duplicates) | A unique `id` tiebreaker on every paged query |
| 5 | **Idea lists never said which ideas were saved**, so a reload showed "Add bookmark" on a saved idea and one click would remove it | Lists return `isBookmarked` for signed-in callers (one extra query per page) |
| 6 | **`updateRoadmap` recalculated each learner in a loop inside one transaction** (four queries each), which would exceed the transaction time limit for large cohorts | One set-based `UPDATE`, covered by tests including 60 learners |
| 7 | **D3: `BusinessIdea.createdById` and `Resource.uploadedById` could point at accounts that no longer exist** | Foreign keys with `ON DELETE SET NULL` (additive migration; clears only dead pointers first; no rows deleted) |

## Dependencies

- **N4 — Zod:** the backend moved from Zod 3 to **Zod 4.6.7**, which contains the fix for the memory-exhaustion advisory. The only code change needed was `err.issues` in `validate.js`. All 351 backend tests pass on it. Default wording of a few automatic validation messages changed; the API's error shape did not. The unused frontend `zod` was removed (N11).
- **Since fixed (Phases 9 and 10):** the Next.js, axios and backend (`tar`, via `bcrypt` 6) advisories. `npm audit --omit=dev` reports 0 vulnerabilities in both apps; only dev-tool advisories (test runner) remain. These were are scheduled for a dependency pass; none was introduced by this phase. They were left alone here on purpose because upgrading them is a separate, separately tested change.

## Accepted risks and known limits

1. **Tokens in JavaScript-readable cookies (F3).** The access and refresh tokens are stored with `js-cookie`, so a cross-site-scripting bug would expose them. The frontend has no `dangerouslySetInnerHTML` and React escapes user text, and the API sends `helmet` headers, which lowers the risk. Since Phase 10 the frontend also sends a **Content-Security-Policy**: scripts only from this site (Next.js still needs `'unsafe-inline'` for its own small inline scripts), requests only to this site and the API (so an injected script cannot send a token to another server), no plugins, no framing, no third-party resources at all (the fonts are served from the site). It is checked in a real browser, including an attempted request to another site being refused. This limits the damage of a cross-site-scripting bug but does not hide the cookies. Moving the refresh token to an httpOnly cookie remains the stronger design, but the API and the site are on different domains, so it needs them on one domain (a rewrite or custom domain) to work in Safari and other browsers that block third-party cookies (needs your decision).
2. **Registration reveals whether an email exists** (409 on a duplicate). Accepted for usability; the register limiter slows enumeration.
3. **Rate limiters are in memory.** Limits reset on restart and are per instance. Fine for one Render instance; a shared store (Redis) would be needed to scale out.
4. **No email verification (A9)**, so an account can be created with an address the person does not own.
5. **Shared-network budget (N12).** The per-IP limit is 600 requests per 15 minutes (it was 200, which a classroom could use up). It is still per IP, so a very large shared network can reach it; `RATE_LIMIT_MAX` tunes it.

## How to repeat this

```bash
cd backend && npm test                      # 14 suites, 351 tests, local test database only
npx jest src/__tests__/phase8.security.test.js
```
The tests refuse to run against any database that is not local and named `*test*` (`backend/jest.setup.js`).
