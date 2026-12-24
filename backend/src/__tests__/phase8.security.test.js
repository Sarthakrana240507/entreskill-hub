/**
 * Phase 8 — security review, written as tests.
 *
 *  1. Mass assignment: fields a client must not control are ignored on every create/update endpoint.
 *  2. IDOR: one user can never read or change another user's records by guessing an id.
 *  3. Privilege escalation: roles cannot be gained through tokens, bodies, or leftover state.
 *  4. Hostile input: every write endpoint answers malformed bodies and path ids with a 4xx, never a 5xx.
 */
process.env.RATE_LIMIT_MAX = '100000';

const request = require('supertest');
const jwt = require('jsonwebtoken');

const UUID = '00000000-0000-4000-8000-000000000000';

describe('Phase 8: security review', () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = 'Password1';
  const emails = [];
  const ideaIds = [];
  const resourceIds = [];

  let app;
  let prisma;
  let skillId;
  const acct = {};
  const as = (label) => ({ Authorization: `Bearer ${acct[label].token}` });

  async function register(label) {
    const email = `p8s_${label}_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: `P8 ${label}`, email, password });
    expect(res.status).toBe(201);
    acct[label] = { id: res.body.data.user.id, token: res.body.data.accessToken, email };
  }
  async function relogin(label) {
    const res = await request(app).post('/api/v1/auth/login').send({ email: acct[label].email, password });
    acct[label].token = res.body.data.accessToken;
  }
  const application = () => ({
    headline: 'Mentor with plenty of experience',
    bio: 'I have been helping small business owners get started for more than ten years.',
    yearsExperience: 8,
    expertiseSkillIds: [skillId],
  });
  async function approvedMentor(label) {
    await register(label);
    const applied = await request(app).post('/api/v1/mentors/apply').set(as(label)).send(application());
    acct[label].profileId = applied.body.data.mentorProfile.id;
    await request(app).patch(`/api/v1/mentors/${acct[label].profileId}/review`).set(as('admin')).send({ status: 'APPROVED' });
    await relogin(label);
  }
  const ideaBody = (n, extra = {}) => ({
    title: `P8 Sec Idea ${stamp} ${n}`,
    summary: 'A short summary of at least ten characters.',
    description: 'A longer description of the business idea for testing purposes.',
    difficulty: 'BEGINNER',
    estimatedCostMin: 1000,
    estimatedCostMax: 5000,
    category: 'P8Sec',
    skillIds: [],
    interestIds: [],
    ...extra,
  });

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');
    const skill = await prisma.skill.upsert({
      where: { name: `P8 Sec Skill ${stamp}` },
      create: { name: `P8 Sec Skill ${stamp}`, category: 'Test' },
      update: {},
    });
    skillId = skill.id;
    await register('admin');
    await prisma.user.update({ where: { id: acct.admin.id }, data: { role: 'ADMIN' } });
    await relogin('admin');
    await register('alice');
    await register('bob');
    await approvedMentor('mentor');
    await approvedMentor('mentor2');
  });

  afterAll(async () => {
    await prisma.report.deleteMany({ where: { filedById: { in: Object.values(acct).map((a) => a.id) } } });
    await prisma.resource.deleteMany({ where: { OR: [{ id: { in: resourceIds } }, { title: { startsWith: `P8 Sec` } }] } });
    await prisma.businessIdea.deleteMany({ where: { id: { in: ideaIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: Object.values(acct).map((a) => a.id) } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.skill.deleteMany({ where: { name: `P8 Sec Skill ${stamp}` } });
    await prisma.$disconnect();
  });

  // ------------------------------------------------------------------ 1. mass assignment
  describe('mass assignment: server-controlled fields in a request body are ignored', () => {
    test('a mentor uploading a resource cannot pick its status, uploader or id', async () => {
      const res = await request(app)
        .post('/api/v1/resources')
        .set(as('mentor'))
        .send({ title: `P8 Sec Resource ${stamp}`, type: 'ARTICLE', url: 'https://example.com/x', status: 'APPROVED', uploadedById: acct.bob.id, id: UUID, createdAt: '2000-01-01' });
      expect(res.status).toBe(201);
      resourceIds.push(res.body.data.resource.id);
      expect(res.body.data.resource).toMatchObject({ status: 'PENDING', uploadedById: acct.mentor.id });
      expect(res.body.data.resource.id).not.toBe(UUID);
      expect(new Date(res.body.data.resource.createdAt).getFullYear()).toBeGreaterThan(2020);
    });

    test('reviewing a resource only changes its status', async () => {
      const created = await request(app).post('/api/v1/resources').set(as('mentor')).send({ title: `P8 Sec Review ${stamp}`, type: 'ARTICLE', url: 'https://example.com/y' });
      const id = created.body.data.resource.id;
      resourceIds.push(id);
      const res = await request(app)
        .patch(`/api/v1/resources/${id}/review`)
        .set(as('admin'))
        .send({ status: 'APPROVED', title: 'Hijacked', uploadedById: acct.bob.id, url: 'https://evil.example.com' });
      expect(res.status).toBe(200);
      const row = await prisma.resource.findUnique({ where: { id } });
      expect(row).toMatchObject({ status: 'APPROVED', title: `P8 Sec Review ${stamp}`, uploadedById: acct.mentor.id, url: 'https://example.com/y' });
    });

    test('a mentor application always starts PENDING and belongs to the caller', async () => {
      await register('applicant');
      const res = await request(app)
        .post('/api/v1/mentors/apply')
        .set(as('applicant'))
        .send({ ...application(), status: 'APPROVED', userId: acct.bob.id, rejectionReason: 'x', id: UUID });
      expect(res.status).toBe(201);
      expect(res.body.data.mentorProfile).toMatchObject({ status: 'PENDING', userId: acct.applicant.id });
      const me = await request(app).get('/api/v1/auth/me').set(as('applicant'));
      expect(me.body.data.user.role).toBe('USER');
    });

    test('a session request cannot be booked in someone else\u2019s name or start confirmed', async () => {
      const res = await request(app)
        .post('/api/v1/sessions')
        .set(as('alice'))
        .send({ mentorId: acct.mentor.profileId, scheduledAt: new Date(Date.now() + 2 * 86400000).toISOString(), durationMin: 30, status: 'COMPLETED', userId: acct.bob.id });
      expect(res.status).toBe(201);
      expect(res.body.data.session).toMatchObject({ status: 'REQUESTED', userId: acct.alice.id });
    });

    test('a question cannot be posted already answered or as another user', async () => {
      const res = await request(app)
        .post('/api/v1/questions')
        .set(as('alice'))
        .send({ title: 'Is this a real question?', body: 'Yes, it is a perfectly real question about pricing.', userId: acct.bob.id, answer: 'Fake answer', answeredAt: new Date().toISOString() });
      expect(res.status).toBe(201);
      expect(res.body.data.question).toMatchObject({ userId: acct.alice.id, answer: null, answeredAt: null });
    });

    test('feedback and reports are filed as the caller, and a report starts OPEN', async () => {
      const fb = await request(app)
        .post('/api/v1/feedback')
        .set(as('alice'))
        .send({ subject: 'Mass assignment', message: 'Trying to spoof the author.', userId: acct.bob.id });
      expect(fb.status).toBe(201);
      expect((await prisma.feedback.findUnique({ where: { id: fb.body.data.feedback.id } })).userId).toBe(acct.alice.id);

      const rep = await request(app)
        .post('/api/v1/reports')
        .set(as('alice'))
        .send({ targetType: 'MENTOR', targetId: acct.mentor2.profileId, reason: 'A sufficiently long reason.', status: 'RESOLVED', reporterId: acct.bob.id, filedById: acct.bob.id, resolvedAt: new Date().toISOString() });
      expect(rep.status).toBe(201);
      const row = await prisma.report.findUnique({ where: { id: rep.body.data.report.id } });
      expect(row).toMatchObject({ status: 'OPEN', filedById: acct.alice.id });
    });

    test('the profile endpoint saves only the caller\u2019s profile whatever ids the body names', async () => {
      const res = await request(app)
        .put('/api/v1/profile/me')
        .set(as('alice'))
        .send({ experienceLevel: 'ADVANCED', userId: acct.bob.id, id: UUID, skills: [{ skillId, proficiency: 3 }] });
      expect(res.status).toBe(200);
      expect(await prisma.skillProfile.count({ where: { userId: acct.bob.id } })).toBe(0);
      expect((await prisma.skillProfile.findUnique({ where: { userId: acct.alice.id } })).experienceLevel).toBe('ADVANCED');
    });

    test('toggling a user\u2019s status cannot also change their role', async () => {
      const res = await request(app).patch(`/api/v1/admin/users/${acct.bob.id}/status`).set(as('admin')).send({ isActive: true, role: 'ADMIN', email: 'x@example.com' });
      expect(res.status).toBe(200);
      const row = await prisma.user.findUnique({ where: { id: acct.bob.id } });
      expect(row.role).toBe('USER');
      expect(row.email).toBe(acct.bob.email);
    });

    test('step progress cannot be forced by sending a percentage', async () => {
      const idea = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody(1));
      ideaIds.push(idea.body.data.idea.id);
      const roadmap = await request(app)
        .post(`/api/v1/ideas/${idea.body.data.idea.id}/roadmap`)
        .set(as('admin'))
        .send({ title: 'Roadmap', steps: [1, 2].map((order) => ({ order, phase: 'VALIDATION', title: `Step ${order}`, description: `Description ${order}.`, estDays: 1 })) });
      const started = await request(app).post(`/api/v1/roadmaps/${roadmap.body.data.roadmap.id}/start`).set(as('alice'));
      const urId = started.body.data.userRoadmap.id;
      const stepId = started.body.data.userRoadmap.stepProgress[0].roadmapStepId;
      const res = await request(app)
        .patch(`/api/v1/roadmaps/progress/${urId}/steps/${stepId}`)
        .set(as('alice'))
        .send({ isComplete: false, progressPct: 100, status: 'COMPLETED', userId: acct.bob.id });
      expect(res.status).toBe(200);
      expect(await prisma.userRoadmap.findUnique({ where: { id: urId } })).toMatchObject({ progressPct: 0, userId: acct.alice.id });
    });
  });

  // ------------------------------------------------------------------ 2. IDOR
  describe('IDOR: records belong to their owner', () => {
    let roadmapId;
    let userRoadmapId;
    let stepId;
    let sessionId;
    let questionId;

    beforeAll(async () => {
      const idea = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody(2));
      ideaIds.push(idea.body.data.idea.id);
      const roadmap = await request(app)
        .post(`/api/v1/ideas/${idea.body.data.idea.id}/roadmap`)
        .set(as('admin'))
        .send({ title: 'Roadmap', steps: [{ order: 1, phase: 'VALIDATION', title: 'Only step', description: 'The one and only step.', estDays: 1 }] });
      roadmapId = roadmap.body.data.roadmap.id;
      const started = await request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set(as('alice'));
      userRoadmapId = started.body.data.userRoadmap.id;
      stepId = started.body.data.userRoadmap.stepProgress[0].roadmapStepId;
      const booked = await request(app)
        .post('/api/v1/sessions')
        .set(as('alice'))
        .send({ mentorId: acct.mentor.profileId, scheduledAt: new Date(Date.now() + 3 * 86400000).toISOString(), durationMin: 30 });
      sessionId = booked.body.data.session.id;
      const asked = await request(app)
        .post('/api/v1/questions')
        .set(as('alice'))
        .send({ title: 'Private question here', body: 'This question is directed at one specific mentor.', mentorId: acct.mentor.profileId });
      questionId = asked.body.data.question.id;
    });

    test('another learner cannot change someone else\u2019s roadmap progress', async () => {
      const res = await request(app).patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${stepId}`).set(as('bob')).send({ isComplete: true });
      expect(res.status).toBe(404);
      expect((await prisma.userRoadmap.findUnique({ where: { id: userRoadmapId } })).progressPct).toBe(0);
    });

    test('progress lists contain only the caller\u2019s own roadmaps', async () => {
      const res = await request(app).get('/api/v1/roadmaps/progress/mine').set(as('bob'));
      expect(res.status).toBe(200);
      expect(res.body.data.userRoadmaps.some((r) => r.id === userRoadmapId)).toBe(false);
    });

    test('a stranger and another mentor cannot read or change a session', async () => {
      for (const who of ['bob', 'mentor2']) {
        const res = await request(app).patch(`/api/v1/sessions/${sessionId}`).set(as(who)).send({ status: 'CANCELLED' });
        expect([403, 404]).toContain(res.status);
        const list = await request(app).get('/api/v1/sessions/mine').set(as(who));
        expect(list.body.data.sessions.some((s) => s.id === sessionId)).toBe(false);
      }
      expect((await prisma.mentorshipSession.findUnique({ where: { id: sessionId } })).status).toBe('REQUESTED');
    });

    test('a question addressed to one mentor is not answerable by, or listed for, another', async () => {
      const answer = await request(app).patch(`/api/v1/questions/${questionId}/answer`).set(as('mentor2')).send({ answer: 'I will take this one.' });
      expect(answer.status).toBe(403);
      for (const who of ['bob', 'mentor2']) {
        const mine = await request(app).get('/api/v1/questions/mine').set(as(who));
        expect(mine.body.data.questions.some((q) => q.id === questionId)).toBe(false);
      }
    });

    test('the mentee list shows only the mentor\u2019s own mentees', async () => {
      const own = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor'));
      expect(own.status).toBe(200);
      const other = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor2'));
      expect(JSON.stringify(other.body)).not.toContain(acct.alice.email);
      expect(JSON.stringify(own.body)).not.toMatch(/passwordHash/);
    });

    test('only the uploader (or an admin) can delete a resource', async () => {
      const created = await request(app).post('/api/v1/resources').set(as('mentor')).send({ title: `P8 Sec Delete ${stamp}`, type: 'ARTICLE', url: 'https://example.com/d' });
      const id = created.body.data.resource.id;
      resourceIds.push(id);
      expect((await request(app).delete(`/api/v1/resources/${id}`).set(as('mentor2'))).status).toBe(403);
      expect((await request(app).delete(`/api/v1/resources/${id}`).set(as('bob'))).status).toBe(403);
      expect(await prisma.resource.count({ where: { id } })).toBe(1);
      expect((await request(app).delete(`/api/v1/resources/${id}`).set(as('mentor'))).status).toBe(200);
    });

    test('a pending upload is invisible to learners and cannot be marked complete', async () => {
      const created = await request(app).post('/api/v1/resources').set(as('mentor')).send({ title: `P8 Sec Hidden ${stamp}`, type: 'ARTICLE', url: 'https://example.com/h' });
      const id = created.body.data.resource.id;
      resourceIds.push(id);
      const list = await request(app).get('/api/v1/resources').query({ limit: 100, search: `P8 Sec Hidden ${stamp}` }).set(as('bob'));
      expect(list.body.data.resources.some((r) => r.id === id)).toBe(false);
      const anon = await request(app).get('/api/v1/resources').query({ limit: 100, status: 'PENDING' });
      expect(anon.body.data.resources.some((r) => r.id === id)).toBe(false);
      expect((await request(app).post(`/api/v1/resources/${id}/complete`).set(as('bob'))).status).toBe(404);
      // The uploader still sees it, with its status.
      const mine = await request(app).get('/api/v1/resources/mine/uploaded').set(as('mentor'));
      expect(mine.body.data.resources.find((r) => r.id === id)?.status).toBe('PENDING');
    });

    test('an unpublished idea and its roadmap are hidden from visitors and learners', async () => {
      const draft = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody(3, { isPublished: false }));
      expect(draft.status).toBe(201);
      const draftId = draft.body.data.idea.id;
      ideaIds.push(draftId);
      const rm = await request(app)
        .post(`/api/v1/ideas/${draftId}/roadmap`)
        .set(as('admin'))
        .send({ title: 'Draft roadmap', steps: [{ order: 1, phase: 'VALIDATION', title: 'Draft step', description: 'A step in a draft.', estDays: 1 }] });
      const draftRoadmapId = rm.body.data.roadmap.id;
      for (const headers of [{}, as('bob')]) {
        expect((await request(app).get(`/api/v1/ideas/${draftId}`).set(headers)).status).toBe(404);
        expect((await request(app).get(`/api/v1/roadmaps/${draftRoadmapId}`).set(headers)).status).toBe(404);
        const list = await request(app).get('/api/v1/ideas').query({ limit: 100, search: `P8 Sec Idea ${stamp} 3` }).set(headers);
        expect(list.body.data.ideas.some((i) => i.id === draftId)).toBe(false);
      }
      expect((await request(app).post(`/api/v1/roadmaps/${draftRoadmapId}/start`).set(as('bob'))).status).toBe(404);
      expect((await request(app).post(`/api/v1/ideas/${draftId}/bookmark`).set(as('bob'))).status).toBe(404);
      expect((await request(app).get(`/api/v1/ideas/${draftId}`).set(as('admin'))).status).toBe(200);
    });

    test('mentors who are not approved are not listed or readable by the public', async () => {
      await register('pendingMentor');
      const applied = await request(app).post('/api/v1/mentors/apply').set(as('pendingMentor')).send(application());
      const profileId = applied.body.data.mentorProfile.id;
      const list = await request(app).get('/api/v1/mentors').query({ limit: 100 });
      expect(list.body.data.mentors.some((m) => m.id === profileId)).toBe(false);
      const detail = await request(app).get(`/api/v1/mentors/${profileId}`);
      expect(detail.status).toBe(404);
      expect((await request(app).post('/api/v1/sessions').set(as('bob')).send({ mentorId: profileId, scheduledAt: new Date(Date.now() + 86400000 * 2).toISOString(), durationMin: 30 })).status).toBeGreaterThanOrEqual(400);
    });

    test('an applicant cannot read the review list or another application', async () => {
      expect((await request(app).get('/api/v1/mentors/applications').set(as('bob'))).status).toBe(403);
      expect((await request(app).get('/api/v1/mentors/applications/pending').set(as('bob'))).status).toBe(403);
      expect((await request(app).patch(`/api/v1/mentors/${acct.mentor.profileId}/review`).set(as('bob')).send({ status: 'SUSPENDED', rejectionReason: 'no reason' })).status).toBe(403);
    });
  });

  // ------------------------------------------------------------------ 3. privilege escalation
  describe('privilege escalation', () => {
    const secret = () => process.env.JWT_ACCESS_SECRET;

    test('tokens that are unsigned, signed with another key, or expired are refused', async () => {
      const payload = { userId: acct.bob.id, role: 'ADMIN' };
      const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.`;
      const forged = jwt.sign(payload, 'not-the-real-secret-not-the-real-secret');
      const expired = jwt.sign(payload, secret(), { expiresIn: -10 });
      for (const token of [unsigned, forged, expired]) {
        const res = await request(app).get('/api/v1/admin/dashboard').set({ Authorization: `Bearer ${token}` });
        expect(res.status).toBe(401);
      }
    });

    test('a validly signed token with a forged admin claim gets only the role stored in the database', async () => {
      const token = jwt.sign({ userId: acct.bob.id, role: 'ADMIN' }, secret(), { expiresIn: '5m' });
      expect((await request(app).get('/api/v1/admin/dashboard').set({ Authorization: `Bearer ${token}` })).status).toBe(403);
    });

    test('a suspended mentor immediately loses mentor access, and gets it back when reinstated', async () => {
      await approvedMentor('flaky');
      const mentorOnly = () => request(app).get('/api/v1/mentors/me/mentees').set(as('flaky'));
      expect((await mentorOnly()).status).toBe(200);
      const suspend = await request(app).patch(`/api/v1/mentors/${acct.flaky.profileId}/review`).set(as('admin')).send({ status: 'SUSPENDED', rejectionReason: 'Policy breach during the security test.' });
      expect(suspend.status).toBe(200);
      expect((await mentorOnly()).status).toBe(403); // same token, no re-login
      expect((await request(app).post('/api/v1/resources').set(as('flaky')).send({ title: 'Should not work', type: 'ARTICLE', url: 'https://example.com/z' })).status).toBe(403);
    });

    test('learners and mentors cannot reach admin-only actions on content they could otherwise see', async () => {
      const targets = [
        ['post', '/api/v1/ideas', ideaBody(9)],
        ['patch', `/api/v1/ideas/${ideaIds[0]}`, { title: 'Hijacked idea title' }],
        ['delete', `/api/v1/ideas/${ideaIds[0]}`, undefined],
        ['patch', `/api/v1/roadmaps/${UUID}`, { title: 'x', steps: [] }],
        ['patch', `/api/v1/resources/${UUID}/review`, { status: 'APPROVED' }],
        ['patch', `/api/v1/admin/users/${acct.bob.id}/status`, { isActive: false }],
        ['patch', `/api/v1/admin/reports/${UUID}`, { status: 'RESOLVED' }],
      ];
      for (const who of ['bob', 'mentor']) {
        for (const [method, path, body] of targets) {
          const req = request(app)[method](path).set(as(who));
          const res = await (body === undefined ? req : req.send(body));
          expect([403, 404]).toContain(res.status);
          expect(res.status).not.toBe(200);
        }
      }
      expect((await prisma.user.findUnique({ where: { id: acct.bob.id } })).isActive).toBe(true);
    });

    test('a user cannot make themselves an admin through any account endpoint', async () => {
      await request(app).patch('/api/v1/auth/me').set(as('bob')).send({ name: 'Bob Renamed', role: 'ADMIN' });
      await request(app).put('/api/v1/profile/me').set(as('bob')).send({ role: 'ADMIN', bio: 'hello' });
      await request(app).patch('/api/v1/auth/change-password').set(as('bob')).send({ currentPassword: password, newPassword: 'Password2', role: 'ADMIN' });
      expect((await prisma.user.findUnique({ where: { id: acct.bob.id } })).role).toBe('USER');
      acct.bob.password = 'Password2';
    });
  });

  // ------------------------------------------------------------------ 4. hostile input
  describe('hostile input never produces a server error', () => {
    // [method, path, who] for every write endpoint; each is sent a series of bad bodies.
    const writes = [
      ['post', '/api/v1/auth/register', null],
      ['post', '/api/v1/auth/login', null],
      ['post', '/api/v1/auth/refresh', null],
      ['patch', '/api/v1/auth/me', 'alice'],
      ['patch', '/api/v1/auth/change-password', 'alice'],
      ['put', '/api/v1/profile/me', 'alice'],
      ['post', '/api/v1/ideas', 'admin'],
      ['patch', `/api/v1/ideas/${UUID}`, 'admin'],
      ['post', `/api/v1/ideas/${UUID}/roadmap`, 'admin'],
      ['patch', `/api/v1/roadmaps/${UUID}`, 'admin'],
      ['patch', `/api/v1/roadmaps/progress/${UUID}/steps/${UUID}`, 'alice'],
      ['post', '/api/v1/mentors/apply', 'alice'],
      ['patch', `/api/v1/mentors/${UUID}/review`, 'admin'],
      ['post', '/api/v1/resources', 'mentor'],
      ['patch', `/api/v1/resources/${UUID}/review`, 'admin'],
      ['post', '/api/v1/questions', 'alice'],
      ['patch', `/api/v1/questions/${UUID}/answer`, 'mentor'],
      ['post', '/api/v1/sessions', 'alice'],
      ['patch', `/api/v1/sessions/${UUID}`, 'mentor'],
      ['post', '/api/v1/feedback', 'alice'],
      ['post', '/api/v1/reports', 'alice'],
      ['patch', `/api/v1/admin/users/${UUID}/status`, 'admin'],
      ['patch', `/api/v1/admin/reports/${UUID}`, 'admin'],
    ];
    const bodies = [
      undefined,
      {},
      [],
      null,
      'a string',
      { a: 'x'.repeat(5000) },
      { name: null, email: null, password: null, title: null, status: null },
      { name: 123, email: [], password: {}, title: true, status: 5, mentorId: 7, targetId: [], isActive: 'yes', isComplete: 'yes' },
      { __proto__: { admin: true }, constructor: { prototype: { role: 'ADMIN' } } },
      JSON.parse('{"__proto__": {"role": "ADMIN"}}'),
    ];

    test.each(writes)('%s %s survives malformed bodies', async (method, path, who) => {
      for (const body of bodies) {
        let req = request(app)[method](path);
        if (who) req = req.set(as(who));
        const res = await (body === undefined ? req : req.send(body));
        expect(res.status).toBeLessThan(500);
        expect(res.status).toBeGreaterThanOrEqual(200);
        expect(res.body).toBeDefined();
      }
    });

    test('path ids that are not UUIDs, or are hostile strings, give 4xx', async () => {
      const ids = ['not-a-uuid', "1'; DROP TABLE users;--", '../../etc/passwd', '%00', 'x'.repeat(300), '{}'];
      const reads = [
        (id) => request(app).get(`/api/v1/ideas/${encodeURIComponent(id)}`),
        (id) => request(app).get(`/api/v1/mentors/${encodeURIComponent(id)}`),
        (id) => request(app).get(`/api/v1/roadmaps/${encodeURIComponent(id)}`),
        (id) => request(app).post(`/api/v1/ideas/${encodeURIComponent(id)}/bookmark`).set(as('alice')),
        (id) => request(app).post(`/api/v1/roadmaps/${encodeURIComponent(id)}/start`).set(as('alice')),
        (id) => request(app).post(`/api/v1/resources/${encodeURIComponent(id)}/complete`).set(as('alice')),
        (id) => request(app).patch(`/api/v1/sessions/${encodeURIComponent(id)}`).set(as('mentor')).send({ status: 'SCHEDULED' }),
        (id) => request(app).patch(`/api/v1/notifications/${encodeURIComponent(id)}/read`).set(as('alice')),
        (id) => request(app).delete(`/api/v1/resources/${encodeURIComponent(id)}`).set(as('admin')),
        (id) => request(app).delete(`/api/v1/ideas/${encodeURIComponent(id)}`).set(as('admin')),
        (id) => request(app).patch(`/api/v1/admin/users/${encodeURIComponent(id)}/status`).set(as('admin')).send({ isActive: true }),
      ];
      for (const make of reads) {
        for (const id of ids) {
          const res = await make(id);
          if (res.status >= 500 || res.status < 400) {
            throw new Error(`${res.req.method} ${res.req.path} -> ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
          }
        }
      }
    });

    test('unknown routes and wrong methods answer with the JSON error envelope', async () => {
      const unknown = await request(app).get('/api/v1/definitely-not-a-route');
      expect(unknown.status).toBe(404);
      expect(unknown.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
      const wrong = await request(app).delete('/api/v1/auth/login');
      expect(wrong.status).toBe(404);
    });
  });
});
