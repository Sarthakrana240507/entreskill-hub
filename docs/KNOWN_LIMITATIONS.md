# EntreSkill Hub — Known limitations

What the product does not do yet, and risks accepted at release. Each item points to its entry in [BUG_TRACKER.md](BUG_TRACKER.md). Nothing here is hidden behaviour: the app does not pretend to do any of it.

## Security and accounts

| Limitation | Effect | Reference |
|---|---|---|
| **Tokens are kept in browser cookies that JavaScript can read** | A cross-site-scripting bug would expose a signed-in session. The app has no `dangerouslySetInnerHTML`, React escapes user text and the API sends `helmet` headers, but the frontend sets no Content-Security-Policy. The recommended fix is an httpOnly refresh cookie plus a CSP, which needs a design decision | F3 |
| **No email verification, no password reset by email** | Anyone can register with an address they do not own, and a forgotten password cannot be recovered by the user. Needs an email provider and credentials | A9 |
| **Registering reveals whether an email is already used** | Accepted for usability; the register limiter (20 per IP per hour) slows enumeration | — |
| **Rate limits live in the server's memory** | They reset when the server restarts and are per instance (fine for the single Render instance; scaling out needs a shared store) | [SECURITY_REVIEW.md](SECURITY_REVIEW.md) |
| **200 requests per 15 minutes per IP** | People on one shared network share it and normal use can reach it. Raising `RATE_LIMIT_MAX` on Render fixes it and needs the owner's approval | N12 |
| **Next.js advisories with no fix inside 14.x** | `next@14.2.35` is the last 14.x release. `npm audit` still lists advisories whose fix is in Next 16 (a major upgrade needing React 19). Those concern features this app does not use (the Image Optimizer with remote patterns, rewrites, Server Actions, middleware, i18n, CSP nonces, custom WebSocket servers), and Vercel hosts it, but the Server Components request-handling advisories are general. Upgrading is a planned, separately tested change | N1 |
| **A10 not confirmed** | The deployed Neon database may still contain the demo accounts (password `Password1`) from an early seed. Someone with database access must check with `SELECT email, role FROM users;` and delete any that should not exist | A10 |

## Features

| Limitation | Effect | Reference |
|---|---|---|
| **Admin idea form is minimal** | It creates an idea (title, summary, description, category, cost, difficulty) and deletes one. It cannot set skills, interests or roadmap steps, edit an existing idea, or publish or unpublish it; those work through the API. An idea without skills cannot be scored by the recommender, and without a roadmap learners cannot start it | F5 |
| **The public ideas list shows the first 20 ideas** | The API paginates (and is tested at its boundaries); the page has no Previous/Next control yet. The admin user list does have one | N8 |
| **Resources are links, not uploads** | A resource is a title, a type and a URL; there is no file or image storage (the `STORAGE_PROVIDER` / Cloudinary entries in `.env.example` are placeholders and are not used) | — |
| **No payments, chat or video calls** | A "session" is a request and a status; the mentor and learner arrange the call themselves | — |

## Operations

| Limitation | Effect |
|---|---|
| **Render free plan sleeps when idle** | The first request after a quiet period can take about a minute |
| **Docker image not built here** | The Dockerfile and `.dockerignore` were reviewed and their install and boot steps rehearsed locally, but `docker build` has not been run (Docker is not installed on the development machine). Render deploys from source, not from the image |
| **No automated post-deploy smoke test** | After each push the read-only checks in [DEPLOYMENT.md](DEPLOYMENT.md) are run by hand |
| **Browser suite is local only** | `e2e/` needs local PostgreSQL and Chrome and is not part of CI |
| **Original `.docx` documents are not updated** | The Markdown documents listed in the README replace them; the `.docx` files are kept for history |
