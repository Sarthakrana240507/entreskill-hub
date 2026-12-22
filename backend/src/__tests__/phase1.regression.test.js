/**
 * Regression tests for the Phase 1 backend stabilization fixes
 * (see docs/PROJECT_AUDIT.md for the finding IDs referenced below).
 *
 * Runs against the isolated test database enforced by jest.setup.js.
 * All rows created here are removed in afterAll.
 */
const request = require('supertest');

const stamp = Date.now();
const password = 'StrongPass1';

describe('Phase 1 — backend stabilization regressions', () => {
  let app;
  let prisma;
  let userToken;
  let adminToken;
  let admin;
  const createdIdeaIds = [];
  const emails = [`p1_user_${stamp}@example.com`, `p1_admin_${stamp}@example.com`];

  async function register(email, name) {
    const res = await request(app).post('/api/v1/auth/register').send({ name, email, password });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  async function createIdea(overrides = {}) {
    const res = await request(app)
      .post('/api/v1/ideas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `P1 Idea ${stamp} ${createdIdeaIds.length}`,
        summary: 'A short summary of at least ten characters.',
        description: 'A longer description of the business idea for testing purposes.',
        difficulty: 'BEGINNER',
        estimatedCostMin: 1000,
        estimatedCostMax: 5000,
        category: 'P1Test',
        skillIds: [],
        interestIds: [],
        ...overrides,
      });
    expect(res.status).toBe(201);
    createdIdeaIds.push(res.body.data.idea.id);
    return res.body.data.idea;
  }

  const step = (order, extra = {}) => ({
    order,
    phase: 'VALIDATION',
    title: `Step number ${order}`,
    description: `Description for step number ${order}.`,
    estDays: 2,
    ...extra,
  });

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');

    userToken = (await register(emails[0], 'P1 User')).accessToken;
    admin = (await register(emails[1], 'P1 Admin')).user;
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
    const login = await request(app).post('/api/v1/auth/login').send({ email: emails[1], password });
    adminToken = login.body.data.accessToken;
  });

  afterAll(async () => {
    await prisma.businessIdea.deleteMany({ where: { id: { in: createdIdeaIds } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  // ---------------------------------------------------------------- A1
  test('A1: concurrent logins for one user all succeed and issue distinct refresh tokens', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => request(app).post('/api/v1/auth/login').send({ email: emails[0], password }))
    );
    results.forEach((r) => expect(r.status).toBe(200));
    const tokens = results.map((r) => r.body.data.refreshToken);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  test('A1: refresh token rotation works and the old token is rejected afterwards', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email: emails[0], password });
    const { refreshToken } = login.body.data;

    const first = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(first.status).toBe(200);
    expect(first.body.data.refreshToken).not.toBe(refreshToken);

    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(reuse.status).toBe(401);
  });

  // ---------------------------------------------------------------- B1 / B5
  test('B1: ?recommended=false is NOT treated as true', async () => {
    const res = await request(app).get('/api/v1/ideas?recommended=false').set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.pagination.personalized).toBeUndefined();
  });

  test('B1: ?recommended=true personalizes; an invalid value is rejected with 422', async () => {
    const ok = await request(app).get('/api/v1/ideas?recommended=true').set('Authorization', `Bearer ${userToken}`);
    expect(ok.body.data.pagination.personalized).toBe(true);

    const bad = await request(app).get('/api/v1/ideas?recommended=maybe');
    expect(bad.status).toBe(422);
  });

  test('B5: personalized results are paginated with real page / total / totalPages', async () => {
    await createIdea({ category: 'P1Paging' });
    await createIdea({ category: 'P1Paging' });
    await createIdea({ category: 'P1Paging' });

    const p1 = await request(app)
      .get('/api/v1/ideas?recommended=true&category=P1Paging&limit=2&page=1')
      .set('Authorization', `Bearer ${userToken}`);
    const p2 = await request(app)
      .get('/api/v1/ideas?recommended=true&category=P1Paging&limit=2&page=2')
      .set('Authorization', `Bearer ${userToken}`);

    expect(p1.body.data.ideas).toHaveLength(2);
    expect(p2.body.data.ideas).toHaveLength(1);
    expect(p1.body.data.pagination).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
    const ids = [...p1.body.data.ideas, ...p2.body.data.ideas].map((i) => i.id);
    expect(new Set(ids).size).toBe(3);
  });

  // ---------------------------------------------------------------- B2
  test('B2: unpublished ideas are hidden from the public and users, visible to admins', async () => {
    const draft = await createIdea({ isPublished: false });

    expect((await request(app).get(`/api/v1/ideas/${draft.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/ideas/${draft.id}`).set('Authorization', `Bearer ${userToken}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/ideas/${draft.id}`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);

    // cannot be bookmarked by a normal user either
    const bookmark = await request(app).post(`/api/v1/ideas/${draft.id}/bookmark`).set('Authorization', `Bearer ${userToken}`);
    expect(bookmark.status).toBe(404);
  });

  test('B2: the roadmap of an unpublished idea is hidden from non-admins', async () => {
    const draft = await createIdea({ isPublished: false });
    const created = await request(app)
      .post(`/api/v1/ideas/${draft.id}/roadmap`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Draft roadmap', steps: [step(1)] });
    expect(created.status).toBe(201);
    const roadmapId = created.body.data.roadmap.id;

    expect((await request(app).get(`/api/v1/roadmaps/${roadmapId}`)).status).toBe(404);
    expect((await request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set('Authorization', `Bearer ${userToken}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/roadmaps/${roadmapId}`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
  });

  // ---------------------------------------------------------------- B3 / B6
  describe('B3: editing a roadmap preserves learner progress', () => {
    let roadmapId;
    let steps;
    let userRoadmapId;

    beforeAll(async () => {
      const idea = await createIdea();
      const created = await request(app)
        .post(`/api/v1/ideas/${idea.id}/roadmap`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Editable roadmap', steps: [step(1), step(2)] });
      roadmapId = created.body.data.roadmap.id;
      steps = created.body.data.roadmap.steps;

      const started = await request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set('Authorization', `Bearer ${userToken}`);
      userRoadmapId = started.body.data.userRoadmap.id;

      const done = await request(app)
        .patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${steps[0].id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ isComplete: true });
      expect(done.body.data.userRoadmap.progressPct).toBe(50);
    });

    test('keeps completed steps, adds progress rows for new steps, recalculates %', async () => {
      const res = await request(app)
        .patch(`/api/v1/roadmaps/${roadmapId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Editable roadmap v2',
          // step 1 moved to the end and renamed (same id), step 2 kept, one new step inserted first
          steps: [step(1, { title: 'Brand new first step' }), { ...step(2), id: steps[1].id }, { ...step(3, { title: 'Renamed step one' }), id: steps[0].id }],
        });
      expect(res.status).toBe(200);
      expect(res.body.data.roadmap.title).toBe('Editable roadmap v2');
      expect(res.body.data.roadmap.steps.map((s) => s.order)).toEqual([1, 2, 3]);

      const mine = await request(app).get('/api/v1/roadmaps/progress/mine').set('Authorization', `Bearer ${userToken}`);
      const ur = mine.body.data.userRoadmaps.find((u) => u.id === userRoadmapId);
      expect(ur.stepProgress).toHaveLength(3);
      const completedIds = ur.stepProgress.filter((p) => p.isComplete).map((p) => p.roadmapStepId);
      expect(completedIds).toEqual([steps[0].id]); // progress survived the edit + reorder
      expect(ur.progressPct).toBe(33); // 1 of 3 steps
      expect(ur.status).toBe('IN_PROGRESS');
    });

    test('removing steps drops only their progress and recalculates; completing all → COMPLETED', async () => {
      const current = await request(app).get(`/api/v1/roadmaps/${roadmapId}`);
      const [, second, third] = current.body.data.roadmap.steps;

      // keep only the 2nd and 3rd steps
      const res = await request(app)
        .patch(`/api/v1/roadmaps/${roadmapId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Trimmed', steps: [{ ...step(1), id: second.id }, { ...step(2), id: third.id }] });
      expect(res.status).toBe(200);

      const afterTrim = await request(app).patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${second.id}`).set('Authorization', `Bearer ${userToken}`).send({ isComplete: true });
      expect(afterTrim.body.data.userRoadmap.progressPct).toBe(100); // third step (the old completed one) already done
      expect(afterTrim.body.data.userRoadmap.status).toBe('COMPLETED');
    });

    test('B3: duplicate step orders and foreign step ids are rejected', async () => {
      const dup = await request(app)
        .patch(`/api/v1/roadmaps/${roadmapId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Dup orders', steps: [step(1), step(1)] });
      expect(dup.status).toBe(422);

      const foreign = await request(app)
        .patch(`/api/v1/roadmaps/${roadmapId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Foreign id', steps: [{ ...step(1), id: '00000000-0000-4000-8000-000000000000' }] });
      expect(foreign.status).toBe(404);
    });

    test('step update response carries the full roadmap (steps in order) so the UI can swap it in', async () => {
      const res = await request(app)
        .patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${steps[1].id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ isComplete: false });
      expect(res.status).toBe(200);
      const ur = res.body.data.userRoadmap;
      expect(ur.roadmap.steps.length).toBeGreaterThan(0);
      expect(ur.roadmap.steps.map((s) => s.order)).toEqual([...ur.roadmap.steps.map((s) => s.order)].sort((x, y) => x - y));
      expect(ur.roadmap.businessIdea).toBeDefined();
      expect(ur.stepProgress.length).toBe(ur.roadmap.steps.length);
    });

    test('B6: updating a step that is not part of the learner roadmap returns 404', async () => {
      const res = await request(app)
        .patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/00000000-0000-4000-8000-000000000000`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ isComplete: true });
      expect(res.status).toBe(404);
    });

    test('a learner cannot update another learner’s progress record', async () => {
      const other = await register(`p1_other_${stamp}@example.com`, 'Other');
      emails.push(`p1_other_${stamp}@example.com`);
      const res = await request(app)
        .patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${steps[0].id}`)
        .set('Authorization', `Bearer ${other.accessToken}`)
        .send({ isComplete: false });
      expect(res.status).toBe(404);
    });
  });

  // ---------------------------------------------------------------- B4
  test('B4: admin list endpoints validate their query strings', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    expect((await request(app).get('/api/v1/admin/users?limit=100000').set(auth)).status).toBe(422);
    expect((await request(app).get('/api/v1/admin/users?role=SUPERUSER').set(auth)).status).toBe(422);
    expect((await request(app).get('/api/v1/admin/users?page=0').set(auth)).status).toBe(422);
    expect((await request(app).get('/api/v1/admin/reports?status=BOGUS').set(auth)).status).toBe(422);

    const ok = await request(app).get('/api/v1/admin/users?limit=1&page=1').set(auth);
    expect(ok.status).toBe(200);
    expect(ok.body.data.users).toHaveLength(1);
    expect(ok.body.data.pagination).toMatchObject({ page: 1, limit: 1 });
    expect(ok.body.data.pagination.totalPages).toBeGreaterThanOrEqual(1);
  });

  test('B4: mentor directory validates and paginates', async () => {
    expect((await request(app).get('/api/v1/mentors?page=0')).status).toBe(422);
    expect((await request(app).get('/api/v1/mentors?limit=9999')).status).toBe(422);
    const ok = await request(app).get('/api/v1/mentors?limit=5');
    expect(ok.status).toBe(200);
    expect(ok.body.data.pagination).toMatchObject({ page: 1, limit: 5 });
  });

  test('admin endpoints still reject non-admins', async () => {
    expect((await request(app).get('/api/v1/admin/users').set('Authorization', `Bearer ${userToken}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/users')).status).toBe(401);
  });

  // ---------------------------------------------------------------- B8 / B11
  test('B8: completing an unknown resource returns 404, not a database error', async () => {
    const res = await request(app)
      .post('/api/v1/resources/00000000-0000-4000-8000-000000000000/complete')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(404);
  });

  test('B8: a pending resource cannot be marked complete; an approved one can', async () => {
    const resource = await prisma.resource.create({
      data: { title: 'P1 resource', type: 'ARTICLE', url: 'https://example.com/p1', status: 'PENDING' },
    });
    try {
      const pending = await request(app).post(`/api/v1/resources/${resource.id}/complete`).set('Authorization', `Bearer ${userToken}`);
      expect(pending.status).toBe(404);

      await prisma.resource.update({ where: { id: resource.id }, data: { status: 'APPROVED' } });
      const approved = await request(app).post(`/api/v1/resources/${resource.id}/complete`).set('Authorization', `Bearer ${userToken}`);
      expect(approved.status).toBe(200);
      expect(approved.body.data.progress.isComplete).toBe(true);
    } finally {
      await prisma.resource.delete({ where: { id: resource.id } });
    }
  });

  test('B11: resource review requires a valid APPROVED/REJECTED status', async () => {
    const resource = await prisma.resource.create({
      data: { title: 'P1 review', type: 'VIDEO', url: 'https://example.com/p1r', status: 'PENDING' },
    });
    try {
      const auth = { Authorization: `Bearer ${adminToken}` };
      expect((await request(app).patch(`/api/v1/resources/${resource.id}/review`).set(auth).send({})).status).toBe(422);
      expect((await request(app).patch(`/api/v1/resources/${resource.id}/review`).set(auth).send({ status: 'PENDING' })).status).toBe(422);
      const ok = await request(app).patch(`/api/v1/resources/${resource.id}/review`).set(auth).send({ status: 'APPROVED' });
      expect(ok.status).toBe(200);
      expect(ok.body.data.resource.status).toBe('APPROVED');
    } finally {
      await prisma.auditLog.deleteMany({ where: { targetId: resource.id } });
      await prisma.resource.delete({ where: { id: resource.id } });
    }
  });

  // ---------------------------------------------------------------- health
  test('GET /health is a liveness probe; GET /health/ready verifies the database', async () => {
    const live = await request(app).get('/health');
    expect(live.status).toBe(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app).get('/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body).toMatchObject({ status: 'ready', database: 'up' });
  });

  test('unknown routes return the standard 404 error envelope', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });
});
