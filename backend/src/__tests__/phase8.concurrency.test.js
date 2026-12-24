/**
 * Phase 8 — concurrency.
 *
 * Real users double-click, open two tabs and retry on slow networks. Each test fires several
 * requests at once (Promise.all) and checks that the outcome is coherent: no 5xx, exactly one
 * winner where only one is allowed, and the stored totals match the data.
 */
const request = require('supertest');

describe('Phase 8: concurrent requests', () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = 'Password1';
  const emails = [];
  const ideaIds = [];

  let app;
  let prisma;
  let skillId;
  const acct = {};
  const as = (label) => ({ Authorization: `Bearer ${acct[label].token}` });
  const noServerErrors = (responses) => responses.forEach((r) => expect(r.status).toBeLessThan(500));
  const statuses = (responses) => responses.map((r) => r.status).sort();

  async function register(label) {
    const email = `p8c_${label}_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: `P8 ${label}`, email, password });
    expect(res.status).toBe(201);
    acct[label] = { id: res.body.data.user.id, token: res.body.data.accessToken, email };
  }

  const application = () => ({
    headline: 'Mentor with plenty of experience',
    bio: 'I have been helping small business owners get started for more than ten years.',
    yearsExperience: 8,
    expertiseSkillIds: [skillId],
  });

  /** An idea with a roadmap of `n` steps, created through the API as the admin. */
  async function ideaWithRoadmap(n) {
    const idea = await request(app)
      .post('/api/v1/ideas')
      .set(as('admin'))
      .send({
        title: `P8 Idea ${stamp} ${ideaIds.length}`,
        summary: 'A short summary of at least ten characters.',
        description: 'A longer description of the business idea for testing purposes.',
        difficulty: 'BEGINNER',
        estimatedCostMin: 1000,
        estimatedCostMax: 5000,
        category: 'P8Test',
        skillIds: [],
        interestIds: [],
      });
    expect(idea.status).toBe(201);
    const ideaId = idea.body.data.idea.id;
    ideaIds.push(ideaId);
    const steps = Array.from({ length: n }, (_, i) => ({
      order: i + 1,
      phase: 'VALIDATION',
      title: `Step ${i + 1}`,
      description: `Description of step ${i + 1}.`,
      estDays: 2,
    }));
    const roadmap = await request(app).post(`/api/v1/ideas/${ideaId}/roadmap`).set(as('admin')).send({ title: 'P8 roadmap', steps });
    expect(roadmap.status).toBe(201);
    return { ideaId, roadmapId: roadmap.body.data.roadmap.id };
  }

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');
    const skill = await prisma.skill.upsert({
      where: { name: `P8 Fixture Skill ${stamp}` },
      create: { name: `P8 Fixture Skill ${stamp}`, category: 'Test' },
      update: {},
    });
    skillId = skill.id;
    await register('admin');
    await prisma.user.update({ where: { id: acct.admin.id }, data: { role: 'ADMIN' } });
    await register('learner');
    await register('mentorA');
    await register('mentorB');
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { actorId: acct.admin.id } });
    await prisma.businessIdea.deleteMany({ where: { id: { in: ideaIds } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.skill.deleteMany({ where: { name: `P8 Fixture Skill ${stamp}` } });
    await prisma.$disconnect();
  });

  describe('roadmap progress', () => {
    test('starting the same roadmap many times at once creates one record with one row per step', async () => {
      const { roadmapId } = await ideaWithRoadmap(4);
      const responses = await Promise.all(
        Array.from({ length: 8 }, () => request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set(as('learner')))
      );
      noServerErrors(responses);
      responses.forEach((r) => expect(r.status).toBe(200));
      const rows = await prisma.userRoadmap.findMany({ where: { userId: acct.learner.id, roadmapId }, include: { stepProgress: true } });
      expect(rows).toHaveLength(1);
      expect(rows[0].stepProgress).toHaveLength(4);
    });

    test('ticking every step at the same moment still ends at 100% and COMPLETED (no lost update)', async () => {
      // Repeated, because the race only shows up some of the time.
      for (let round = 0; round < 5; round += 1) {
        const { roadmapId } = await ideaWithRoadmap(6);
        const started = await request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set(as('learner'));
        const userRoadmapId = started.body.data.userRoadmap.id;
        const steps = await prisma.roadmapStep.findMany({ where: { roadmapId } });

        const responses = await Promise.all(
          steps.map((s) =>
            request(app).patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${s.id}`).set(as('learner')).send({ isComplete: true })
          )
        );
        noServerErrors(responses);
        responses.forEach((r) => expect(r.status).toBe(200));

        const row = await prisma.userRoadmap.findUnique({ where: { id: userRoadmapId }, include: { stepProgress: true } });
        expect(row.stepProgress.every((p) => p.isComplete)).toBe(true);
        expect({ pct: row.progressPct, status: row.status }).toEqual({ pct: 100, status: 'COMPLETED' });
        expect(row.completedAt).not.toBeNull();
      }
    });

    test('ticking and un-ticking at the same moment leaves progress equal to the steps actually ticked', async () => {
      const { roadmapId } = await ideaWithRoadmap(6);
      const started = await request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set(as('learner'));
      const userRoadmapId = started.body.data.userRoadmap.id;
      const steps = await prisma.roadmapStep.findMany({ where: { roadmapId }, orderBy: { order: 'asc' } });
      // First tick everything, then flip the odd-numbered steps back while ticking nothing new.
      await Promise.all(steps.map((s) => request(app).patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${s.id}`).set(as('learner')).send({ isComplete: true })));
      const responses = await Promise.all(
        steps
          .filter((s) => s.order % 2 === 1)
          .map((s) => request(app).patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${s.id}`).set(as('learner')).send({ isComplete: false }))
      );
      noServerErrors(responses);
      const row = await prisma.userRoadmap.findUnique({ where: { id: userRoadmapId }, include: { stepProgress: true } });
      const ticked = row.stepProgress.filter((p) => p.isComplete).length;
      expect(ticked).toBe(3);
      expect(row.progressPct).toBe(Math.round((ticked / 6) * 100));
      expect(row.status).toBe('IN_PROGRESS');
      expect(row.completedAt).toBeNull();
    });
  });

  describe('bookmarks', () => {
    test('rapid double-clicks never error and never create a duplicate', async () => {
      const { ideaId } = await ideaWithRoadmap(1);
      const responses = await Promise.all(Array.from({ length: 10 }, () => request(app).post(`/api/v1/ideas/${ideaId}/bookmark`).set(as('learner'))));
      noServerErrors(responses);
      responses.forEach((r) => expect([200, 201]).toContain(r.status));
      const count = await prisma.bookmark.count({ where: { userId: acct.learner.id, businessIdeaId: ideaId } });
      expect(count).toBeLessThanOrEqual(1);
    });
  });

  describe('accounts', () => {
    test('registering one email many times at once creates exactly one account', async () => {
      const email = `p8c_dupe_${stamp}@example.com`;
      emails.push(email);
      const responses = await Promise.all(
        Array.from({ length: 6 }, () => request(app).post('/api/v1/auth/register').send({ name: 'P8 Dupe', email, password }))
      );
      noServerErrors(responses);
      expect(statuses(responses)).toEqual([201, 409, 409, 409, 409, 409]);
      expect(await prisma.user.count({ where: { email } })).toBe(1);
    });

    test('applying as a mentor many times at once creates exactly one application', async () => {
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => request(app).post('/api/v1/mentors/apply').set(as('mentorA')).send(application()))
      );
      noServerErrors(responses);
      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(await prisma.mentorProfile.count({ where: { userId: acct.mentorA.id } })).toBe(1);
    });

    test('using one refresh token twice at the same moment lets at most one through', async () => {
      const login = await request(app).post('/api/v1/auth/login').send({ email: acct.learner.email, password });
      const refreshToken = login.body.data.refreshToken;
      const responses = await Promise.all(
        Array.from({ length: 4 }, () => request(app).post('/api/v1/auth/refresh').send({ refreshToken }))
      );
      noServerErrors(responses);
      expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    });
  });

  describe('mentorship', () => {
    let profileId;
    let sessionId;

    beforeAll(async () => {
      const applied = await request(app).post('/api/v1/mentors/apply').set(as('mentorB')).send(application());
      profileId = applied.body.data.mentorProfile.id;
      const approved = await request(app).patch(`/api/v1/mentors/${profileId}/review`).set(as('admin')).send({ status: 'APPROVED' });
      expect(approved.status).toBe(200);
      // The approval changed the role in the database; sign in again to hold a current token.
      const login = await request(app).post('/api/v1/auth/login').send({ email: acct.mentorB.email, password });
      acct.mentorB.token = login.body.data.accessToken;
    });

    beforeEach(async () => {
      const when = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
      const booked = await request(app).post('/api/v1/sessions').set(as('learner')).send({ mentorId: profileId, scheduledAt: when, durationMin: 30 });
      expect(booked.status).toBe(201);
      sessionId = booked.body.data.session.id;
    });

    test('confirming a session twice at once: one succeeds, the other is refused', async () => {
      const responses = await Promise.all(
        [1, 2, 3].map(() => request(app).patch(`/api/v1/sessions/${sessionId}`).set(as('mentorB')).send({ status: 'SCHEDULED' }))
      );
      noServerErrors(responses);
      expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
      expect((await prisma.mentorshipSession.findUnique({ where: { id: sessionId } })).status).toBe('SCHEDULED');
    });

    test('the mentor confirming while the learner cancels ends in exactly one coherent state', async () => {
      const responses = await Promise.all([
        request(app).patch(`/api/v1/sessions/${sessionId}`).set(as('mentorB')).send({ status: 'SCHEDULED' }),
        request(app).patch(`/api/v1/sessions/${sessionId}`).set(as('learner')).send({ status: 'CANCELLED' }),
      ]);
      noServerErrors(responses);
      const final = (await prisma.mentorshipSession.findUnique({ where: { id: sessionId } })).status;
      expect(['SCHEDULED', 'CANCELLED']).toContain(final);
      // A confirmed session may still be cancelled afterwards, so both orders are legitimate; what must never
      // happen is a reported success that the stored state contradicts.
      if (final === 'CANCELLED') expect(responses[1].status).toBe(200);
    });

    test('answering a question twice at once keeps the first answer and refuses the rest', async () => {
      const asked = await request(app)
        .post('/api/v1/questions')
        .set(as('learner'))
        .send({ title: 'How do I price my work?', body: 'I am starting a tailoring business and need pricing advice.', mentorId: profileId });
      expect(asked.status).toBe(201);
      const questionId = asked.body.data.question.id;
      const responses = await Promise.all(
        ['First answer wins.', 'Second answer loses.', 'Third answer loses.'].map((answer) =>
          request(app).patch(`/api/v1/questions/${questionId}/answer`).set(as('mentorB')).send({ answer })
        )
      );
      noServerErrors(responses);
      expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
      const stored = await prisma.question.findUnique({ where: { id: questionId } });
      const winner = responses.find((r) => r.status === 200);
      expect(stored.answer).toBe(winner.body.data.question.answer);
    });

    test('a question that already has an answer refuses a second one, one after the other', async () => {
      const asked = await request(app)
        .post('/api/v1/questions')
        .set(as('learner'))
        .send({ title: 'Which licence do I need?', body: 'I want to sell homemade food and am unsure about licences.', mentorId: profileId });
      expect(asked.status).toBe(201);
      const questionId = asked.body.data.question.id;
      const first = await request(app).patch(`/api/v1/questions/${questionId}/answer`).set(as('mentorB')).send({ answer: 'You need an FSSAI registration.' });
      expect(first.status).toBe(200);
      const second = await request(app).patch(`/api/v1/questions/${questionId}/answer`).set(as('mentorB')).send({ answer: 'Actually, something else entirely.' });
      expect(second.status).toBe(409);
      const stored = await prisma.question.findUnique({ where: { id: questionId } });
      expect(stored.answer).toBe('You need an FSSAI registration.');
    });
  });

  describe('content moderation', () => {
    test('approving and rejecting one resource at the same moment never errors and ends in one of the two states', async () => {
      const created = await request(app)
        .post('/api/v1/resources')
        .set(as('admin'))
        .send({ title: `P8 Resource ${stamp}`, type: 'ARTICLE', url: 'https://example.com/a' });
      expect(created.status).toBe(201);
      const id = created.body.data.resource.id;
      const responses = await Promise.all([
        request(app).patch(`/api/v1/resources/${id}/review`).set(as('admin')).send({ status: 'APPROVED' }),
        request(app).patch(`/api/v1/resources/${id}/review`).set(as('admin')).send({ status: 'REJECTED' }),
      ]);
      noServerErrors(responses);
      expect(['APPROVED', 'REJECTED']).toContain((await prisma.resource.findUnique({ where: { id } })).status);
      await prisma.resource.delete({ where: { id } });
    });

    test('marking a resource complete repeatedly at once keeps a single progress row', async () => {
      const created = await request(app)
        .post('/api/v1/resources')
        .set(as('admin'))
        .send({ title: `P8 Resource B ${stamp}`, type: 'ARTICLE', url: 'https://example.com/b' });
      const id = created.body.data.resource.id;
      const responses = await Promise.all(Array.from({ length: 6 }, () => request(app).post(`/api/v1/resources/${id}/complete`).set(as('learner'))));
      noServerErrors(responses);
      expect(await prisma.resourceProgress.count({ where: { userId: acct.learner.id, resourceId: id } })).toBe(1);
      await prisma.resource.delete({ where: { id } });
    });
  });
});
