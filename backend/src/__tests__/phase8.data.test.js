/**
 * Phase 8 — data integrity and query behaviour.
 *
 *  - Idea lists tell a signed-in user which ideas they have saved (the list used to forget after a reload).
 *  - Editing a roadmap recalculates every enrolled learner in one pass, correctly, whatever state they were in.
 *  - D3: ideas and resources can only point at accounts that exist; removing an account keeps the content.
 */
process.env.RATE_LIMIT_MAX = '100000';

const request = require('supertest');

describe('Phase 8: data integrity', () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = 'Password1';
  const emails = [];
  const ideaIds = [];
  let app;
  let prisma;
  const acct = {};
  const as = (label) => ({ Authorization: `Bearer ${acct[label].token}` });

  async function register(label) {
    const email = `p8d_${label}_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: `P8 ${label}`, email, password });
    expect(res.status).toBe(201);
    acct[label] = { id: res.body.data.user.id, token: res.body.data.accessToken, email };
  }
  const step = (order) => ({ order, phase: 'VALIDATION', title: `Step ${order}`, description: `Description of step ${order}.`, estDays: 1 });
  async function ideaWithRoadmap(n, tag) {
    const idea = await request(app)
      .post('/api/v1/ideas')
      .set(as('admin'))
      .send({
        title: `P8 Data Idea ${stamp} ${tag}`,
        summary: 'A short summary of at least ten characters.',
        description: 'A longer description of the business idea for testing purposes.',
        difficulty: 'BEGINNER',
        estimatedCostMin: 1000,
        estimatedCostMax: 5000,
        category: 'P8Data',
        skillIds: [],
        interestIds: [],
      });
    expect(idea.status).toBe(201);
    ideaIds.push(idea.body.data.idea.id);
    const roadmap = await request(app)
      .post(`/api/v1/ideas/${idea.body.data.idea.id}/roadmap`)
      .set(as('admin'))
      .send({ title: 'P8 roadmap', steps: Array.from({ length: n }, (_, i) => step(i + 1)) });
    expect(roadmap.status).toBe(201);
    return { ideaId: idea.body.data.idea.id, roadmap: roadmap.body.data.roadmap };
  }

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');
    await register('admin');
    await prisma.user.update({ where: { id: acct.admin.id }, data: { role: 'ADMIN' } });
    for (const l of ['a', 'b', 'c', 'd']) await register(l);
  });

  afterAll(async () => {
    await prisma.businessIdea.deleteMany({ where: { id: { in: ideaIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: acct.admin.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  describe('bookmark state in lists', () => {
    test('both the normal and the personalised list report which ideas the caller saved, and only theirs', async () => {
      const { ideaId } = await ideaWithRoadmap(1, 'bm');
      await request(app).post(`/api/v1/ideas/${ideaId}/bookmark`).set(as('a'));
      const find = (res) => res.body.data.ideas.find((i) => i.id === ideaId);
      const q = { search: `P8 Data Idea ${stamp} bm`, limit: 100 };

      expect(find(await request(app).get('/api/v1/ideas').query(q).set(as('a'))).isBookmarked).toBe(true);
      expect(find(await request(app).get('/api/v1/ideas').query(q).set(as('b'))).isBookmarked).toBe(false);
      expect(find(await request(app).get('/api/v1/ideas').query(q))).not.toHaveProperty('isBookmarked'); // visitors: no flag

      const ranked = { ...q, recommended: 'true' };
      expect(find(await request(app).get('/api/v1/ideas').query(ranked).set(as('a'))).isBookmarked).toBe(true);
      expect(find(await request(app).get('/api/v1/ideas').query(ranked).set(as('b'))).isBookmarked).toBe(false);
    });

    test('removing the bookmark clears the flag', async () => {
      const { ideaId } = await ideaWithRoadmap(1, 'bm2');
      await request(app).post(`/api/v1/ideas/${ideaId}/bookmark`).set(as('a'));
      await request(app).post(`/api/v1/ideas/${ideaId}/bookmark`).set(as('a'));
      const res = await request(app).get('/api/v1/ideas').query({ search: `P8 Data Idea ${stamp} bm2` }).set(as('a'));
      expect(res.body.data.ideas[0].isBookmarked).toBe(false);
    });
  });

  describe('editing a roadmap recalculates every enrolled learner', () => {
    test('learners in different states end up with the right percentage and status', async () => {
      const { roadmap } = await ideaWithRoadmap(2, 'rm');
      const start = (l) => request(app).post(`/api/v1/roadmaps/${roadmap.id}/start`).set(as(l));
      const tick = (l, ur, stepId) => request(app).patch(`/api/v1/roadmaps/progress/${ur}/steps/${stepId}`).set(as(l)).send({ isComplete: true });
      const urs = {};
      for (const l of ['a', 'b', 'c', 'd']) urs[l] = (await start(l)).body.data.userRoadmap.id;
      const [s1, s2] = (await prisma.roadmapStep.findMany({ where: { roadmapId: roadmap.id }, orderBy: { order: 'asc' } })).map((s) => s.id);
      await tick('b', urs.b, s1); //                 b: 1 of 2
      await tick('c', urs.c, s1); await tick('c', urs.c, s2); // c: 2 of 2 -> COMPLETED
      // a: nothing ticked; d: nothing ticked
      // A stale status the edit must repair: b has progress but is recorded as NOT_STARTED.
      await prisma.userRoadmap.update({ where: { id: urs.b }, data: { status: 'NOT_STARTED' } });

      // Add a third step: c drops from 100% to 67% and is no longer complete; b goes 50% -> 33%; a and d stay at 0.
      const current = (await request(app).get(`/api/v1/roadmaps/${roadmap.id}`).set(as('admin'))).body.data.roadmap.steps;
      const edited = await request(app)
        .patch(`/api/v1/roadmaps/${roadmap.id}`)
        .set(as('admin'))
        .send({ title: 'P8 roadmap', steps: [...current.map((s) => ({ id: s.id, order: s.order, phase: s.phase, title: s.title, description: s.description, estDays: s.estDays })), step(3)] });
      expect(edited.status).toBe(200);

      const row = (l) => prisma.userRoadmap.findUnique({ where: { id: urs[l] } });
      expect(await row('a')).toMatchObject({ progressPct: 0, status: 'IN_PROGRESS', completedAt: null });
      expect(await row('b')).toMatchObject({ progressPct: 33, status: 'IN_PROGRESS', completedAt: null });
      const c = await row('c');
      expect(c).toMatchObject({ progressPct: 67, status: 'IN_PROGRESS', completedAt: null });
      expect(await row('d')).toMatchObject({ progressPct: 0 });

      // Remove the new step again: c is complete again, keeping a completion time.
      const steps2 = (await request(app).get(`/api/v1/roadmaps/${roadmap.id}`).set(as('admin'))).body.data.roadmap.steps;
      const back = await request(app)
        .patch(`/api/v1/roadmaps/${roadmap.id}`)
        .set(as('admin'))
        .send({ title: 'P8 roadmap', steps: steps2.slice(0, 2).map((s) => ({ id: s.id, order: s.order, phase: s.phase, title: s.title, description: s.description, estDays: s.estDays })) });
      expect(back.status).toBe(200);
      const c2 = await row('c');
      expect(c2).toMatchObject({ progressPct: 100, status: 'COMPLETED' });
      expect(c2.completedAt).not.toBeNull();
      expect(await row('b')).toMatchObject({ progressPct: 50, status: 'IN_PROGRESS' });
    });

    test('a roadmap with many learners is updated well inside the transaction limit', async () => {
      const { roadmap } = await ideaWithRoadmap(3, 'many');
      const users = [];
      for (let i = 0; i < 60; i += 1) {
        const email = `p8d_bulk_${stamp}_${i}@example.com`;
        emails.push(email);
        users.push({ id: `p8d-bulk-${stamp}-${i}`, name: `Bulk ${i}`, email, passwordHash: 'x' });
      }
      await prisma.user.createMany({ data: users });
      const steps = await prisma.roadmapStep.findMany({ where: { roadmapId: roadmap.id } });
      for (const u of users) {
        await prisma.userRoadmap.create({
          data: { userId: u.id, roadmapId: roadmap.id, status: 'IN_PROGRESS', stepProgress: { create: steps.map((s) => ({ roadmapStepId: s.id })) } },
        });
      }
      const current = (await request(app).get(`/api/v1/roadmaps/${roadmap.id}`).set(as('admin'))).body.data.roadmap.steps;
      const started = Date.now();
      const res = await request(app)
        .patch(`/api/v1/roadmaps/${roadmap.id}`)
        .set(as('admin'))
        .send({ title: 'P8 roadmap', steps: [...current.map((s) => ({ id: s.id, order: s.order, phase: s.phase, title: s.title, description: s.description, estDays: s.estDays })), step(4)] });
      expect(res.status).toBe(200);
      expect(Date.now() - started).toBeLessThan(4000);
      const rows = await prisma.userRoadmap.findMany({ where: { roadmapId: roadmap.id }, include: { stepProgress: true } });
      expect(rows).toHaveLength(60);
      rows.forEach((r) => {
        expect(r.stepProgress).toHaveLength(4);
        expect(r.progressPct).toBe(0);
      });
    });
  });

  describe('D3: ideas and resources point at real accounts', () => {
    test('an idea or resource cannot be created for an account that does not exist', async () => {
      await expect(
        prisma.businessIdea.create({
          data: { title: `P8 Orphan ${stamp}`, slug: `p8-orphan-${stamp}`, summary: 's'.repeat(12), description: 'd'.repeat(24), estimatedCostMin: 1, estimatedCostMax: 2, category: 'x', createdById: 'no-such-user' },
        })
      ).rejects.toMatchObject({ code: 'P2003' });
      await expect(
        prisma.resource.create({ data: { title: `P8 Orphan ${stamp}`, type: 'ARTICLE', url: 'https://example.com', uploadedById: 'no-such-user' } })
      ).rejects.toMatchObject({ code: 'P2003' });
    });

    test('removing an account keeps its ideas and resources and clears the pointer', async () => {
      await register('leaver');
      const idea = await prisma.businessIdea.create({
        data: { title: `P8 Leaver Idea ${stamp}`, slug: `p8-leaver-${stamp}`, summary: 's'.repeat(12), description: 'd'.repeat(24), estimatedCostMin: 1, estimatedCostMax: 2, category: 'x', createdById: acct.leaver.id },
      });
      ideaIds.push(idea.id);
      const resource = await prisma.resource.create({ data: { title: `P8 Leaver Resource ${stamp}`, type: 'ARTICLE', url: 'https://example.com', status: 'APPROVED', uploadedById: acct.leaver.id } });
      await prisma.user.delete({ where: { id: acct.leaver.id } });
      expect((await prisma.businessIdea.findUnique({ where: { id: idea.id } })).createdById).toBeNull();
      expect((await prisma.resource.findUnique({ where: { id: resource.id } })).uploadedById).toBeNull();
      await prisma.resource.delete({ where: { id: resource.id } });
    });

    test('the API still serves an idea or resource whose author is gone', async () => {
      const idea = ideaIds[ideaIds.length - 1];
      expect((await request(app).get(`/api/v1/ideas/${idea}`)).status).toBe(200);
    });
  });
});
