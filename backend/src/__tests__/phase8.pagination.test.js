/**
 * Phase 8 — pagination boundaries and awkward query values on every paged list.
 *
 * Checks: bad page/limit values are rejected with 422 (never a 500), the totals add up, the last page
 * and a page past the end behave, an absurd page number is handled, and walking all pages returns each
 * row exactly once (a stable order, so nothing is skipped or repeated between pages).
 */
// This suite sends several hundred read requests from one address; lift the per-IP cap for this file only.
process.env.RATE_LIMIT_MAX = '100000';

const request = require('supertest');

describe('Phase 8: pagination boundaries', () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = 'Password1';
  const emails = [];
  let app;
  let prisma;
  let adminToken;
  const admin = () => ({ Authorization: `Bearer ${adminToken}` });

  // Every paged list, with the property that holds its rows and a way to identify a row.
  const lists = [
    { name: 'ideas', path: '/api/v1/ideas', key: 'ideas', auth: false },
    { name: 'mentors', path: '/api/v1/mentors', key: 'mentors', auth: false },
    { name: 'resources', path: '/api/v1/resources', key: 'resources', auth: false },
    { name: 'admin users', path: '/api/v1/admin/users', key: 'users', auth: true },
    { name: 'admin reports', path: '/api/v1/admin/reports', key: 'reports', auth: true },
    { name: 'admin audit log', path: '/api/v1/admin/audit-logs', key: 'logs', auth: true },
    { name: 'admin feedback', path: '/api/v1/admin/feedback', key: 'feedback', auth: true },
  ];

  const get = (list, query = '') => {
    const req = request(app).get(`${list.path}${query}`);
    return list.auth ? req.set(admin()) : req;
  };

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');
    const email = `p8p_admin_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'P8 Pager', email, password });
    expect(res.status).toBe(201);
    await prisma.user.update({ where: { id: res.body.data.user.id }, data: { role: 'ADMIN' } });
    adminToken = res.body.data.accessToken;
    // Make sure the lists are not empty so the arithmetic below means something.
    await prisma.feedback.create({ data: { userId: res.body.data.user.id, subject: 'P8 pager feedback', message: 'Pager check' } });
    await prisma.auditLog.create({ data: { actorId: res.body.data.user.id, action: 'P8_PAGER_CHECK' } });
  });

  afterAll(async () => {
    await prisma.feedback.deleteMany({ where: { subject: 'P8 pager feedback' } });
    await prisma.auditLog.deleteMany({ where: { action: 'P8_PAGER_CHECK' } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  describe.each(lists)('$name', (list) => {
    test('defaults are reported and the page count is ceil(total / limit)', async () => {
      const res = await get(list);
      expect(res.status).toBe(200);
      const { pagination } = res.body.data;
      expect(pagination.page).toBe(1);
      expect(pagination.limit).toBeGreaterThanOrEqual(1);
      expect(pagination.totalPages).toBe(Math.ceil(pagination.total / pagination.limit));
      expect(res.body.data[list.key].length).toBeLessThanOrEqual(pagination.limit);
      expect(res.body.data[list.key].length).toBe(Math.min(pagination.total, pagination.limit));
    });

    test.each(['0', '-1', 'abc', '1.5', ''])('page=%p is rejected with 422', async (page) => {
      expect((await get(list, `?page=${page}`)).status).toBe(422);
    });

    test.each(['0', '-5', '101', '1000', 'abc', '2.5'])('limit=%p is rejected with 422', async (limit) => {
      expect((await get(list, `?limit=${limit}`)).status).toBe(422);
    });

    test('limit=100 (the maximum) and limit=1 (the minimum) are accepted', async () => {
      const big = await get(list, '?limit=100');
      expect(big.status).toBe(200);
      expect(big.body.data[list.key].length).toBeLessThanOrEqual(100);
      const one = await get(list, '?limit=1');
      expect(one.status).toBe(200);
      expect(one.body.data[list.key].length).toBeLessThanOrEqual(1);
    });

    test('a page past the end is an empty list with the same total, not an error', async () => {
      const first = await get(list, '?limit=5');
      const { total, totalPages } = first.body.data.pagination;
      const past = await get(list, `?limit=5&page=${totalPages + 1}`);
      expect(past.status).toBe(200);
      expect(past.body.data[list.key]).toEqual([]);
      expect(past.body.data.pagination.total).toBe(total);
    });

    test('an absurdly large page number never causes a server error', async () => {
      for (const page of ['2147483647', '9999999999', '1e21', '99999999999999999999']) {
        const res = await get(list, `?page=${page}`);
        const why = `${list.path}?page=${page} -> ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`;
        if (![200, 422].includes(res.status)) throw new Error(why);
        if (res.status === 200 && res.body.data[list.key].length !== 0) throw new Error(`rows returned for a page far past the end: ${why}`);
      }
    });

    test('walking every page returns each row exactly once and the last page holds the remainder', async () => {
      const probe = await get(list, '?limit=1');
      const total = probe.body.data.pagination.total;
      if (total < 2) return; // nothing to walk on a (near) empty list
      const limit = Math.min(100, Math.max(1, Math.ceil(total / 4)));
      const seen = [];
      let page = 1;
      let pages = 1;
      do {
        const res = await get(list, `?limit=${limit}&page=${page}`);
        if (res.status !== 200) throw new Error(`${list.path}?limit=${limit}&page=${page} -> ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
        pages = res.body.data.pagination.totalPages;
        seen.push(...res.body.data[list.key].map((row) => row.id));
        page += 1;
      } while (page <= pages);
      // Rows may be created by other suites while this runs only if they are not run in band; they are.
      expect(seen.length).toBe(total);
      expect(new Set(seen).size).toBe(total);
      const last = await get(list, `?limit=${limit}&page=${pages}`);
      expect(last.body.data[list.key].length).toBe(total - limit * (pages - 1));
    });
  });

  describe('awkward search text never breaks a list', () => {
    const nasty = ["%", "_", "'", '"', "\\", "' OR 1=1 --", '<script>alert(1)</script>', 'a'.repeat(500), '%00', '😀'];
    test.each([
      ['ideas', '/api/v1/ideas', 'search', false],
      ['mentors', '/api/v1/mentors', 'search', false],
      ['resources', '/api/v1/resources', 'search', false],
      ['admin users', '/api/v1/admin/users', 'search', true],
    ])('%s', async (_name, path, param, auth) => {
      for (const text of nasty) {
        const req = request(app).get(path).query({ [param]: text });
        const res = await (auth ? req.set(admin()) : req);
        if (![200, 422].includes(res.status)) throw new Error(`${res.req.method} ${res.req.path} -> ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
      }
    });

    test('a literal % or _ matches text, not "everything"', async () => {
      const literal = await request(app).get('/api/v1/ideas').query({ search: `zzz_no_such_idea_${stamp}%` });
      expect(literal.status).toBe(200);
      expect(literal.body.data.ideas).toEqual([]);
    });
  });
});
