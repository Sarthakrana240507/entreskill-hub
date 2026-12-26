/**
 * Admin idea management: editing changes only what the request names, and drafts are listable by admins alone.
 *
 * Regression: with Zod 4 the update schema inherited the create defaults, so a PATCH naming only a title
 * published a draft, reset the launch time and deleted every skill and interest of the idea.
 */
process.env.RATE_LIMIT_MAX = '100000';

const request = require('supertest');

describe('Phase 10: admin idea management', () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const emails = [];
  const ideaIds = [];
  const acct = {};
  let app;
  let prisma;
  let skills;
  let interests;
  const as = (l) => ({ Authorization: `Bearer ${acct[l].token}` });

  async function register(label) {
    const email = `p10_${label}_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: `P10 ${label}`, email, password: 'Password1' });
    expect(res.status).toBe(201);
    acct[label] = { id: res.body.data.user.id, token: res.body.data.accessToken };
  }

  async function makeIdea(tag, extra = {}) {
    const res = await request(app)
      .post('/api/v1/ideas')
      .set(as('admin'))
      .send({
        title: `P10 Idea ${stamp} ${tag}`,
        summary: 'A short summary of at least ten characters.',
        description: 'A longer description of the business idea for testing purposes.',
        difficulty: 'INTERMEDIATE',
        estimatedCostMin: 2000,
        estimatedCostMax: 9000,
        timeToLaunchDays: 45,
        category: 'P10',
        skillIds: skills.slice(0, 2).map((s) => ({ skillId: s.id, weight: 4 })),
        interestIds: interests.slice(0, 2).map((i) => i.id),
        isPublished: false,
        ...extra,
      });
    expect(res.status).toBe(201);
    ideaIds.push(res.body.data.idea.id);
    return res.body.data.idea.id;
  }
  const stored = (id) =>
    prisma.businessIdea.findUnique({ where: { id }, include: { ideaSkills: true, ideaInterests: true } });

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');
    await register('admin');
    await prisma.user.update({ where: { id: acct.admin.id }, data: { role: 'ADMIN' } });
    await register('learner');
    skills = (await request(app).get('/api/v1/profile/skills')).body.data.skills;
    interests = (await request(app).get('/api/v1/profile/interests')).body.data.interests;
    expect(skills.length).toBeGreaterThan(2);
    expect(interests.length).toBeGreaterThan(2);
  });

  afterAll(async () => {
    await prisma.businessIdea.deleteMany({ where: { id: { in: ideaIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: acct.admin.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  describe('a partial update changes only the named fields', () => {
    test('renaming an idea leaves its draft status, launch time, skills and interests alone', async () => {
      const id = await makeIdea('rename');
      const res = await request(app).patch(`/api/v1/ideas/${id}`).set(as('admin')).send({ title: `P10 Renamed ${stamp}` });
      expect(res.status).toBe(200);
      const after = await stored(id);
      expect(after.title).toBe(`P10 Renamed ${stamp}`);
      expect(after.isPublished).toBe(false);
      expect(after.timeToLaunchDays).toBe(45);
      expect(after.ideaSkills).toHaveLength(2);
      expect(after.ideaSkills.every((s) => s.weight === 4)).toBe(true);
      expect(after.ideaInterests).toHaveLength(2);
    });

    test('publishing changes nothing else', async () => {
      const id = await makeIdea('publish');
      const res = await request(app).patch(`/api/v1/ideas/${id}`).set(as('admin')).send({ isPublished: true });
      expect(res.status).toBe(200);
      const after = await stored(id);
      expect(after.isPublished).toBe(true);
      expect(after.ideaSkills).toHaveLength(2);
      expect(after.timeToLaunchDays).toBe(45);
      expect((await request(app).get(`/api/v1/ideas/${id}`)).status).toBe(200); // now visible to visitors
    });

    test('unpublishing hides it from visitors again', async () => {
      const id = await makeIdea('unpublish', { isPublished: true });
      await request(app).patch(`/api/v1/ideas/${id}`).set(as('admin')).send({ isPublished: false });
      expect((await request(app).get(`/api/v1/ideas/${id}`)).status).toBe(404);
      expect((await request(app).get(`/api/v1/ideas/${id}`).set(as('admin'))).status).toBe(200);
    });

    test('skills and interests are replaced only when they are sent, and an empty list clears them', async () => {
      const id = await makeIdea('replace');
      await request(app).patch(`/api/v1/ideas/${id}`).set(as('admin')).send({ skillIds: [{ skillId: skills[2].id, weight: 5 }] });
      let after = await stored(id);
      expect(after.ideaSkills.map((s) => s.skillId)).toEqual([skills[2].id]);
      expect(after.ideaInterests).toHaveLength(2); // untouched

      await request(app).patch(`/api/v1/ideas/${id}`).set(as('admin')).send({ interestIds: [] });
      after = await stored(id);
      expect(after.ideaInterests).toHaveLength(0);
      expect(after.ideaSkills).toHaveLength(1); // untouched
    });

    test('the cost range is still checked when only one end is sent together with the other', async () => {
      const id = await makeIdea('cost');
      const bad = await request(app).patch(`/api/v1/ideas/${id}`).set(as('admin')).send({ estimatedCostMin: 9000, estimatedCostMax: 100 });
      expect(bad.status).toBe(422);
    });

    test('a learner cannot edit', async () => {
      const id = await makeIdea('forbidden');
      const res = await request(app).patch(`/api/v1/ideas/${id}`).set(as('learner')).send({ title: 'Hijacked idea title' });
      expect(res.status).toBe(403);
    });
  });

  describe('listing drafts', () => {
    const find = (res, id) => res.body.data.ideas.find((i) => i.id === id);

    test('an admin who asks sees drafts; everyone else never does', async () => {
      const draft = await makeIdea('listed-draft');
      const q = { search: `P10 Idea ${stamp} listed-draft`, includeDrafts: 'true', limit: 50 };

      const adminRes = await request(app).get('/api/v1/ideas').query(q).set(as('admin'));
      expect(adminRes.status).toBe(200);
      expect(find(adminRes, draft)).toMatchObject({ isPublished: false });

      for (const caller of [null, 'learner']) {
        let req = request(app).get('/api/v1/ideas').query(q);
        if (caller) req = req.set(as(caller));
        const res = await req;
        expect(res.status).toBe(200);
        expect(find(res, draft)).toBeUndefined();
      }
    });

    test('without the flag an admin sees only published ideas, as before', async () => {
      const draft = await makeIdea('hidden-draft');
      const res = await request(app).get('/api/v1/ideas').query({ search: `P10 Idea ${stamp} hidden-draft` }).set(as('admin'));
      expect(find(res, draft)).toBeUndefined();
    });

    test('includeDrafts=false and junk values behave', async () => {
      const off = await request(app).get('/api/v1/ideas').query({ includeDrafts: 'false' }).set(as('admin'));
      expect(off.status).toBe(200);
      const junk = await request(app).get('/api/v1/ideas').query({ includeDrafts: 'maybe' }).set(as('admin'));
      expect(junk.status).toBe(422);
    });
  });

  describe('personalised ranking only on request', () => {
    test('a signed-in caller gets the plain newest-first list unless they ask for matches', async () => {
      const plain = await request(app).get('/api/v1/ideas').set(as('learner'));
      expect(plain.status).toBe(200);
      expect(plain.body.data.pagination.personalized).toBeUndefined();

      for (const off of ['false', '0']) {
        const res = await request(app).get('/api/v1/ideas').query({ recommended: off }).set(as('learner'));
        expect(res.body.data.pagination.personalized).toBeUndefined();
      }

      const ranked = await request(app).get('/api/v1/ideas').query({ recommended: 'true' }).set(as('learner'));
      expect(ranked.body.data.pagination.personalized).toBe(true);
    });

    test('a visitor gets the plain list even when asking for matches', async () => {
      const res = await request(app).get('/api/v1/ideas').query({ recommended: 'true' });
      expect(res.status).toBe(200);
      expect(res.body.data.pagination.personalized).toBeUndefined();
    });
  });
});
