/** Renders the OpenAPI spec as the Markdown API reference (docs/API_REFERENCE.md). */
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function roleOf(summary) {
  if (/admin only|\(Admin\)/i.test(summary)) return 'Admin';
  if (/mentor or admin/i.test(summary)) return 'Mentor or Admin';
  if (/\(Mentor or requester\)/i.test(summary)) return 'Mentor or requester';
  if (/\(Mentor only\)/i.test(summary)) return 'Mentor';
  return null;
}

function renderApiReference(spec) {
  const groups = new Map();
  for (const [p, ops] of Object.entries(spec.paths)) {
    for (const m of METHODS) {
      const op = ops[m];
      if (!op) continue;
      const tag = (op.tags && op.tags[0]) || 'Other';
      if (!groups.has(tag)) groups.set(tag, []);
      const signedIn = op.security === undefined || (Array.isArray(op.security) && op.security.length > 0);
      const params = (op.parameters || []).filter((x) => x.in === 'query').map((x) => x.name);
      groups.get(tag).push({ m: m.toUpperCase(), p, summary: (op.summary || '').replace(/\|/g, '\\|'), signedIn, params, codes: Object.keys(op.responses || {}) });
    }
  }
  const lines = [
    '# EntreSkill Hub — API reference',
    '',
    '> Generated from `backend/src/docs/paths.yaml` by `npm run docs:generate` (in `backend/`). Do not edit by hand: a test fails when this file is out of date.',
    '> The interactive version is Swagger UI at `/api-docs` on a local backend (it is off in production unless `ENABLE_API_DOCS=true`).',
    '',
    '## Conventions',
    '',
    '- **Base URL:** `/api/v1` (live: `https://entreskill-hub-api-mqlt.onrender.com/api/v1`).',
    '- **Success:** `{ "success": true, "data": { ... } }`. **Failure:** `{ "success": false, "error": { "code", "message", "details?" } }` with `VALIDATION_ERROR` (422), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409) or `RATE_LIMITED` (429).',
    '- **Authentication:** `Authorization: Bearer <access token>` (valid 15 minutes). Obtain a pair from `POST /auth/login` or `/auth/register`; renew with `POST /auth/refresh` (the refresh token is single use and rotates; reusing an old one is refused). Role and active status are re-read from the database on every request.',
    '- **Pagination:** list endpoints take `page` (1 to 1,000,000, default 1) and `limit` (1 to 100; defaults vary) and return `pagination: { page, limit, total, totalPages }`. Order is stable (newest first, then id).',
    '- **Rate limits (per IP):** 600 requests / 15 min overall, 10 failed logins / 15 min, 20 registrations / hour (`429`).',
    '- **Request bodies:** JSON, at most 1 MB. Unknown fields are ignored; fields the server owns (`role`, `status`, `userId`, ...) cannot be set by the client.',
    '',
    'The "Access" column says who may call the route: **Public** (no token needed), **Signed in**, or the role named in the summary (checked by the server).',
  ];
  for (const [tag, rows] of groups) {
    lines.push('', `## ${tag}`, '', '| Method | Path | What it does | Access | Query parameters | Responses |', '|---|---|---|---|---|---|');
    for (const r of rows) {
      const access = roleOf(r.summary) || (r.signedIn ? 'Signed in' : 'Public');
      lines.push(`| ${r.m} | \`${r.p}\` | ${r.summary} | ${access} | ${r.params.length ? r.params.map((x) => `\`${x}\``).join(', ') : '–'} | ${r.codes.join(', ')} |`);
    }
  }
  return `${lines.join('\n')}\n`;
}

module.exports = { renderApiReference };
