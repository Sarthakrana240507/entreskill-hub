/**
 * Phase 5 — resources and mentorship (BUG_TRACKER: B7, B9, B10, A12).
 *
 * Every operation is exercised through the real HTTP API against the isolated test database,
 * with USER, MENTOR and ADMIN accounts created through the real registration and review workflow.
 */
const request = require('supertest');

const UUID = '00000000-0000-4000-8000-000000000000';

describe('Phase 5: resources and mentorship', () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = 'Password1';
  const emails = [];
  const resourceTitlePrefix = `P5 ${stamp}`;
  const days = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString();

  let app;
  let prisma;
  let skillId;
  const acct = {}; // label -> { id, token, name, profileId? }

  const as = (label) => ({ Authorization: `Bearer ${acct[label].token}` });

  async function register(label) {
    const email = `p5_${label}_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: `P5 ${label}`, email, password });
    expect(res.status).toBe(201);
    acct[label] = { id: res.body.data.user.id, token: res.body.data.accessToken, name: `P5 ${label}` };
  }

  const application = (extra = {}) => ({
    headline: 'Mentor with plenty of experience',
    bio: 'I have been helping small business owners get started for more than ten years.',
    yearsExperience: 8,
    expertiseSkillIds: [skillId],
    ...extra,
  });

  const review = (profileId, body) =>
    request(app).patch(`/api/v1/mentors/${profileId}/review`).set(as('admin')).send(body);

  async function makeApprovedMentor(label) {
    await register(label);
    const applied = await request(app).post('/api/v1/mentors/apply').set(as(label)).send(application());
    expect(applied.status).toBe(201);
    acct[label].profileId = applied.body.data.mentorProfile.id;
    expect((await review(acct[label].profileId, { status: 'APPROVED' })).status).toBe(200);
  }

  const notificationsOf = async (label) =>
    (await request(app).get('/api/v1/notifications/mine').set(as(label))).body.data;

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');

    const skill = await prisma.skill.upsert({
      where: { name: `P5 Fixture Skill ${stamp}` },
      create: { name: `P5 Fixture Skill ${stamp}`, category: 'Test' },
      update: {},
    });
    skillId = skill.id;

    await register('admin');
    await prisma.user.update({ where: { id: acct.admin.id }, data: { role: 'ADMIN' } });
    await register('learner');
    await register('other');
    await makeApprovedMentor('mentor');
    await makeApprovedMentor('mentor2');
  });

  afterAll(async () => {
    await prisma.resource.deleteMany({ where: { title: { startsWith: resourceTitlePrefix } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.skill.deleteMany({ where: { name: `P5 Fixture Skill ${stamp}` } });
    await prisma.$disconnect();
  });

  // ------------------------------------------------------------------ A12
  describe('A12: account name and notifications', () => {
    test('PATCH /auth/me changes only the name', async () => {
      const res = await request(app)
        .patch('/api/v1/auth/me')
        .set(as('learner'))
        .send({ name: '  Renamed Learner  ', role: 'ADMIN', email: 'attacker@example.com', isActive: false });
      expect(res.status).toBe(200);
      expect(res.body.data.user.name).toBe('Renamed Learner');
      expect(res.body.data.user.role).toBe('USER');
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);

      const row = await prisma.user.findUnique({ where: { id: acct.learner.id } });
      expect(row).toMatchObject({ name: 'Renamed Learner', role: 'USER', isActive: true });
      expect(row.email).toBe(`p5_learner_${stamp}@example.com`);
    });

    test('rejects an invalid name and anonymous callers', async () => {
      expect((await request(app).patch('/api/v1/auth/me').set(as('learner')).send({ name: 'x' })).status).toBe(422);
      expect((await request(app).patch('/api/v1/auth/me').set(as('learner')).send({})).status).toBe(422);
      expect((await request(app).patch('/api/v1/auth/me').send({ name: 'Nobody Here' })).status).toBe(401);
    });

    test('notifications report an unread count and read-all only touches the caller’s own', async () => {
      await prisma.notification.createMany({
        data: [
          { userId: acct.other.id, title: 'a', body: 'a' },
          { userId: acct.other.id, title: 'b', body: 'b' },
          { userId: acct.learner.id, title: 'c', body: 'c' },
        ],
      });
      const before = await notificationsOf('other');
      expect(before.unreadCount).toBe(2);

      const res = await request(app).patch('/api/v1/notifications/read-all').set(as('other'));
      expect(res.status).toBe(200);
      expect(res.body.data.updated).toBe(2);

      expect((await notificationsOf('other')).unreadCount).toBe(0);
      expect((await notificationsOf('learner')).unreadCount).toBeGreaterThan(0);
      expect((await request(app).patch('/api/v1/notifications/read-all')).status).toBe(401);
    });
  });

  // ------------------------------------------------------------------ B9
  describe('B9: mentor applications can be re-submitted, suspended and reinstated', () => {
    test('rejection needs a reason; after it the applicant can apply again and be approved', async () => {
      await register('applicant');
      const first = await request(app).post('/api/v1/mentors/apply').set(as('applicant')).send(application());
      expect(first.status).toBe(201);
      const id = first.body.data.mentorProfile.id;

      expect((await review(id, { status: 'REJECTED' })).status).toBe(422);
      expect((await review(id, { status: 'REJECTED', rejectionReason: 'Please add more detail' })).status).toBe(200);

      const mine = await request(app).get('/api/v1/mentors/me/application').set(as('applicant'));
      expect(mine.body.data.mentorProfile).toMatchObject({ status: 'REJECTED', rejectionReason: 'Please add more detail' });
      expect((await notificationsOf('applicant')).notifications[0].body).toMatch(/Please add more detail/);

      const second = await prisma.skill.create({ data: { name: `P5 Second Skill ${stamp}`, category: 'Test' } });
      const again = await request(app)
        .post('/api/v1/mentors/apply')
        .set(as('applicant'))
        .send(application({ headline: 'Improved headline for the retry', expertiseSkillIds: [second.id] }));
      expect(again.status).toBe(200);
      expect(again.body.data.mentorProfile).toMatchObject({
        id, status: 'PENDING', rejectionReason: null, headline: 'Improved headline for the retry',
      });
      expect(again.body.data.mentorProfile.expertise.map((e) => e.skillId)).toEqual([second.id]);

      expect((await review(id, { status: 'APPROVED' })).status).toBe(200);
      expect((await prisma.user.findUnique({ where: { id: acct.applicant.id } })).role).toBe('MENTOR');
      await prisma.skill.delete({ where: { id: second.id } });
    });

    test('a pending, approved or suspended mentor cannot apply again', async () => {
      const approved = await request(app).post('/api/v1/mentors/apply').set(as('mentor')).send(application());
      expect(approved.status).toBe(409);

      await register('pending');
      expect((await request(app).post('/api/v1/mentors/apply').set(as('pending')).send(application())).status).toBe(201);
      expect((await request(app).post('/api/v1/mentors/apply').set(as('pending')).send(application())).status).toBe(409);
    });

    test('suspension needs an approved mentor and a reason, removes the role and the listing, and can be reversed', async () => {
      await makeApprovedMentor('susp');
      const id = acct.susp.profileId;

      expect((await review(id, { status: 'SUSPENDED' })).status).toBe(422);
      expect((await review(id, { status: 'APPROVED' })).status).toBe(409); // already approved
      expect((await review(id, { status: 'SUSPENDED', rejectionReason: 'Complaints received' })).status).toBe(200);

      expect((await prisma.user.findUnique({ where: { id: acct.susp.id } })).role).toBe('USER');
      expect((await request(app).get('/api/v1/mentors/me/mentees').set(as('susp'))).status).toBe(403);
      expect((await request(app).get(`/api/v1/mentors/${id}`)).status).toBe(404);
      const directory = await request(app).get('/api/v1/mentors?limit=100');
      expect(directory.body.data.mentors.map((m) => m.id)).not.toContain(id);
      expect((await request(app).post('/api/v1/mentors/apply').set(as('susp')).send(application())).status).toBe(409);
      expect((await notificationsOf('susp')).notifications[0].title).toMatch(/suspended/i);
      expect(await prisma.auditLog.findFirst({ where: { targetId: id, action: 'MENTOR_SUSPENDED' } })).not.toBeNull();

      expect((await review(id, { status: 'APPROVED' })).status).toBe(200); // reinstated
      expect((await prisma.user.findUnique({ where: { id: acct.susp.id } })).role).toBe('MENTOR');
    });

    test('only an approved mentor can be suspended, and an unknown application is a 404', async () => {
      await register('pend2');
      const applied = await request(app).post('/api/v1/mentors/apply').set(as('pend2')).send(application());
      const res = await review(applied.body.data.mentorProfile.id, { status: 'SUSPENDED', rejectionReason: 'Too early' });
      expect(res.status).toBe(409);
      expect((await review(UUID, { status: 'APPROVED' })).status).toBe(404);
    });

    test('the applications list is admin-only and filterable by status', async () => {
      const pending = await request(app).get('/api/v1/mentors/applications?status=PENDING').set(as('admin'));
      expect(pending.status).toBe(200);
      expect(pending.body.data.applications.every((a) => a.status === 'PENDING')).toBe(true);
      expect(pending.body.data.applications.some((a) => a.userId === acct.pending.id)).toBe(true);

      const approved = await request(app).get('/api/v1/mentors/applications?status=APPROVED').set(as('admin'));
      expect(approved.body.data.applications.some((a) => a.userId === acct.mentor.id)).toBe(true);

      expect((await request(app).get('/api/v1/mentors/applications?status=BOGUS').set(as('admin'))).status).toBe(422);
      expect((await request(app).get('/api/v1/mentors/applications').set(as('learner'))).status).toBe(403);
      expect((await request(app).get('/api/v1/mentors/applications')).status).toBe(401);
    });

    test('a user without an application gets null from /mentors/me/application', async () => {
      const res = await request(app).get('/api/v1/mentors/me/application').set(as('other'));
      expect(res.status).toBe(200);
      expect(res.body.data.mentorProfile).toBeNull();
    });
  });

  // ------------------------------------------------------------------ Q&A
  describe('questions: addressing, ownership and notifications', () => {
    const ask = (label, body) => request(app).post('/api/v1/questions').set(as(label)).send(body);
    const question = { title: 'How do I price my work?', body: 'I am starting a tailoring business and need pricing advice.' };

    test('a question to an approved mentor notifies that mentor', async () => {
      const res = await ask('learner', { ...question, mentorId: acct.mentor.profileId });
      expect(res.status).toBe(201);
      const inbox = await notificationsOf('mentor');
      expect(inbox.notifications.some((n) => n.title === 'New question for you' && n.body.includes(question.title))).toBe(true);
      acct.learner.questionId = res.body.data.question.id;
    });

    test('cannot target a non-approved mentor, an unknown mentor, or yourself', async () => {
      const applicantProfile = await prisma.mentorProfile.findUnique({ where: { userId: acct.pending.id } });
      expect((await ask('learner', { ...question, mentorId: applicantProfile.id })).status).toBe(400);
      expect((await ask('learner', { ...question, mentorId: UUID })).status).toBe(400);
      expect((await ask('mentor', { ...question, mentorId: acct.mentor.profileId })).status).toBe(400);
    });

    test('only the addressed mentor can answer, never the asker, and the asker is notified', async () => {
      const id = acct.learner.questionId;
      const answer = { answer: 'Start from your costs and add a fair margin.' };

      expect((await request(app).patch(`/api/v1/questions/${id}/answer`).set(as('mentor2')).send(answer)).status).toBe(403);
      expect((await request(app).patch(`/api/v1/questions/${id}/answer`).set(as('learner')).send(answer)).status).toBe(403);
      expect((await request(app).patch(`/api/v1/questions/${UUID}/answer`).set(as('mentor')).send(answer)).status).toBe(404);

      const ok = await request(app).patch(`/api/v1/questions/${id}/answer`).set(as('mentor')).send(answer);
      expect(ok.status).toBe(200);
      expect(ok.body.data.question.answer).toBe(answer.answer);
      expect((await notificationsOf('learner')).notifications.some((n) => n.title === 'Your question was answered')).toBe(true);

      const mine = await request(app).get('/api/v1/questions/mine').set(as('learner'));
      expect(mine.body.data.questions.find((q) => q.id === id).mentor.user.name).toBe('P5 mentor');
      expect((await request(app).get('/api/v1/questions/mine').set(as('other'))).body.data.questions).toHaveLength(0);
    });

    test('a mentor cannot answer, or even see as "open", a question they asked themselves', async () => {
      const asked = await ask('mentor2', question);
      expect(asked.status).toBe(201);
      const id = asked.body.data.question.id;
      expect((await request(app).patch(`/api/v1/questions/${id}/answer`).set(as('mentor2')).send({ answer: 'Answering myself.' })).status).toBe(403);
      const own = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor2'));
      expect(own.body.data.openQuestions.map((q) => q.id)).not.toContain(id);
      const peer = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor'));
      expect(peer.body.data.openQuestions.map((q) => q.id)).toContain(id);
    });

    test('an unaddressed question shows up for mentors, but not for its author, and any mentor may answer it', async () => {
      const asked = await ask('other', question);
      expect(asked.status).toBe(201);
      const id = asked.body.data.question.id;

      const dash = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor2'));
      expect(dash.body.data.openQuestions.map((q) => q.id)).toContain(id);
      expect((await request(app).patch(`/api/v1/questions/${id}/answer`).set(as('learner')).send({ answer: 'Not a mentor' })).status).toBe(403);

      const ok = await request(app).patch(`/api/v1/questions/${id}/answer`).set(as('mentor2')).send({ answer: 'Happy to help with this.' });
      expect(ok.status).toBe(200);
      const after = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor2'));
      expect(after.body.data.openQuestions.map((q) => q.id)).not.toContain(id);
    });
  });

  // ------------------------------------------------------------------ B7
  describe('B7: session ownership and transitions', () => {
    const book = (label, body) => request(app).post('/api/v1/sessions').set(as(label)).send(body);
    const move = (label, id, status) => request(app).patch(`/api/v1/sessions/${id}`).set(as(label)).send({ status });
    const bookable = () => ({ mentorId: acct.mentor.profileId, scheduledAt: days(2), durationMin: 30, notes: 'Pricing help' });

    test('a booking needs a future time and an available mentor, and cannot be made with yourself', async () => {
      expect((await book('learner', { ...bookable(), scheduledAt: days(-1) })).status).toBe(422);
      expect((await book('learner', { ...bookable(), mentorId: UUID })).status).toBe(400);
      const applicantProfile = await prisma.mentorProfile.findUnique({ where: { userId: acct.pending.id } });
      expect((await book('learner', { ...bookable(), mentorId: applicantProfile.id })).status).toBe(400);
      expect((await book('mentor', bookable())).status).toBe(400);
      expect((await request(app).post('/api/v1/sessions').send(bookable())).status).toBe(401);
    });

    test('request → confirm → (too early) → cancel, with the counterpart notified each time', async () => {
      const created = await book('learner', bookable());
      expect(created.status).toBe(201);
      expect(created.body.data.session.status).toBe('REQUESTED');
      const id = created.body.data.session.id;
      expect((await notificationsOf('mentor')).notifications.some((n) => n.title === 'New session request')).toBe(true);

      expect((await move('learner', id, 'SCHEDULED')).status).toBe(403); // the learner cannot confirm
      expect((await move('mentor', id, 'COMPLETED')).status).toBe(409); // cannot skip a step

      expect((await move('mentor', id, 'SCHEDULED')).body.data.session.status).toBe('SCHEDULED');
      expect((await notificationsOf('learner')).notifications.some((n) => n.title === 'Session confirmed')).toBe(true);

      const early = await move('mentor', id, 'COMPLETED');
      expect(early.status).toBe(400); // it has not started yet
      expect(early.body.error.message).toMatch(/started/i);

      expect((await move('learner', id, 'CANCELLED')).body.data.session.status).toBe('CANCELLED');
      expect((await notificationsOf('mentor')).notifications.some((n) => n.title === 'Session cancelled')).toBe(true);
    });

    test('completed and cancelled sessions are final', async () => {
      const id = (await book('learner', bookable())).body.data.session.id;
      expect((await move('mentor', id, 'CANCELLED')).status).toBe(200);
      for (const next of ['SCHEDULED', 'COMPLETED', 'CANCELLED']) {
        expect((await move('mentor', id, next)).status).toBe(409);
      }
      expect((await move('learner', id, 'CANCELLED')).status).toBe(409);
      expect((await prisma.mentorshipSession.findUnique({ where: { id } })).status).toBe('CANCELLED');
    });

    test('a started session can be completed by its mentor; a past request cannot be confirmed', async () => {
      const past = await prisma.mentorshipSession.create({
        data: { mentorId: acct.mentor.profileId, userId: acct.learner.id, scheduledAt: new Date(Date.now() - 3600 * 1000), status: 'SCHEDULED' },
      });
      expect((await move('learner', past.id, 'COMPLETED')).status).toBe(403);
      const done = await move('mentor', past.id, 'COMPLETED');
      expect(done.status).toBe(200);
      expect(done.body.data.session.status).toBe('COMPLETED');
      expect((await notificationsOf('learner')).notifications.some((n) => n.title === 'Session completed')).toBe(true);

      const stale = await prisma.mentorshipSession.create({
        data: { mentorId: acct.mentor.profileId, userId: acct.learner.id, scheduledAt: new Date(Date.now() - 3600 * 1000), status: 'REQUESTED' },
      });
      expect((await move('mentor', stale.id, 'SCHEDULED')).status).toBe(400);
      expect((await move('mentor', stale.id, 'CANCELLED')).status).toBe(200);
    });

    test('people who are not part of the session cannot see or change it (404)', async () => {
      const id = (await book('learner', bookable())).body.data.session.id;
      for (const outsider of ['other', 'mentor2', 'admin']) {
        for (const next of ['SCHEDULED', 'CANCELLED']) {
          expect((await move(outsider, id, next)).status).toBe(404);
        }
      }
      expect((await move('mentor', UUID, 'CANCELLED')).status).toBe(404);
      expect((await request(app).patch(`/api/v1/sessions/${id}`).send({ status: 'CANCELLED' })).status).toBe(401);
      expect((await prisma.mentorshipSession.findUnique({ where: { id } })).status).toBe('REQUESTED');
      expect((await request(app).get('/api/v1/sessions/mine').set(as('other'))).body.data.sessions).toHaveLength(0);
    });

    test('invalid status values are rejected and the session notes cannot be overwritten', async () => {
      const id = (await book('learner', bookable())).body.data.session.id;
      expect((await move('mentor', id, 'REQUESTED')).status).toBe(422);
      expect((await move('mentor', id, 'BOGUS')).status).toBe(422);
      await request(app).patch(`/api/v1/sessions/${id}`).set(as('mentor')).send({ status: 'SCHEDULED', notes: 'overwritten', userId: acct.other.id });
      const row = await prisma.mentorshipSession.findUnique({ where: { id } });
      expect(row).toMatchObject({ notes: 'Pricing help', userId: acct.learner.id, status: 'SCHEDULED' });
    });

    test('two concurrent updates leave one winner and one conflict', async () => {
      const id = (await book('learner', bookable())).body.data.session.id;
      const [confirm, cancel] = await Promise.all([move('mentor', id, 'SCHEDULED'), move('learner', id, 'CANCELLED')]);
      const final = (await prisma.mentorshipSession.findUnique({ where: { id } })).status;
      // Either order is legitimate, but the responses must agree with what was stored, and nothing may crash.
      if (final === 'CANCELLED') {
        expect(cancel.status).toBe(200);
        expect([200, 409]).toContain(confirm.status);
      } else {
        expect(final).toBe('SCHEDULED');
        expect(confirm.status).toBe(200);
        expect(cancel.status).toBe(409);
      }
    });

    test('the mentor dashboard lists their sessions and counts requests', async () => {
      const res = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor'));
      expect(res.status).toBe(200);
      expect(res.body.data.sessions.length).toBeGreaterThan(0);
      expect(res.body.data.sessions.every((s) => s.user && s.user.name)).toBe(true);
      expect(typeof res.body.data.requestedSessions).toBe('number');
      const other = await request(app).get('/api/v1/mentors/me/mentees').set(as('mentor2'));
      expect(other.body.data.sessions).toHaveLength(0);
    });
  });

  // ------------------------------------------------------------------ B10
  describe('B10: who can see which resources', () => {
    const upload = (label, title) =>
      request(app).post('/api/v1/resources').set(as(label)).send({ title: `${resourceTitlePrefix} ${title}`, type: 'ARTICLE', url: 'https://example.com/a' });
    const list = (label, qs = '') => {
      const req = request(app).get(`/api/v1/resources?limit=100${qs}`);
      return label ? req.set(as(label)) : req;
    };
    const titles = (res) => res.body.data.resources.map((r) => r.title).filter((t) => t.startsWith(resourceTitlePrefix));
    let mineId;
    let othersId;
    let adminsId;

    beforeAll(async () => {
      mineId = (await upload('mentor', 'mentor-pending')).body.data.resource.id;
      othersId = (await upload('mentor2', 'mentor2-pending')).body.data.resource.id;
      adminsId = (await upload('admin', 'admin-approved')).body.data.resource.id;
    });

    test('mentor uploads start PENDING and admin uploads are approved', async () => {
      expect((await prisma.resource.findUnique({ where: { id: mineId } })).status).toBe('PENDING');
      expect((await prisma.resource.findUnique({ where: { id: adminsId } })).status).toBe('APPROVED');
    });

    test('anonymous visitors and learners only see approved resources, even when they ask for another status', async () => {
      for (const who of [null, 'learner']) {
        expect(titles(await list(who))).toEqual([`${resourceTitlePrefix} admin-approved`]);
        expect(titles(await list(who, '&status=PENDING'))).toEqual([`${resourceTitlePrefix} admin-approved`]);
      }
    });

    test('a mentor sees approved resources plus their own uploads, never another mentor’s pending ones', async () => {
      expect(titles(await list('mentor')).sort()).toEqual([`${resourceTitlePrefix} admin-approved`, `${resourceTitlePrefix} mentor-pending`]);
      expect(titles(await list('mentor2')).sort()).toEqual([`${resourceTitlePrefix} admin-approved`, `${resourceTitlePrefix} mentor2-pending`]);
      expect(titles(await list('mentor', '&status=PENDING'))).toEqual([`${resourceTitlePrefix} mentor-pending`]);
      expect(titles(await list('mentor', '&status=REJECTED'))).toEqual([]);
      expect(titles(await list('mentor', '&status=APPROVED'))).toEqual([`${resourceTitlePrefix} admin-approved`]);
    });

    test('an admin sees everything and can filter by status', async () => {
      expect(titles(await list('admin')).sort()).toEqual([
        `${resourceTitlePrefix} admin-approved`, `${resourceTitlePrefix} mentor-pending`, `${resourceTitlePrefix} mentor2-pending`,
      ]);
      expect(titles(await list('admin', '&status=PENDING')).sort()).toEqual([
        `${resourceTitlePrefix} mentor-pending`, `${resourceTitlePrefix} mentor2-pending`,
      ]);
      expect(titles(await list('admin', '&status=REJECTED'))).toEqual([]);
    });

    test('approving or rejecting notifies the uploader, and reviewing your own upload notifies nobody', async () => {
      expect((await request(app).patch(`/api/v1/resources/${mineId}/review`).set(as('admin')).send({ status: 'APPROVED' })).status).toBe(200);
      expect((await notificationsOf('mentor')).notifications.some((n) => n.title === 'Resource approved')).toBe(true);
      expect((await request(app).patch(`/api/v1/resources/${othersId}/review`).set(as('admin')).send({ status: 'REJECTED' })).status).toBe(200);
      expect((await notificationsOf('mentor2')).notifications.some((n) => n.title === 'Resource not approved')).toBe(true);
      expect((await notificationsOf('admin')).notifications.some((n) => /Resource/.test(n.title))).toBe(false);
      expect((await request(app).patch(`/api/v1/resources/${UUID}/review`).set(as('admin')).send({ status: 'APPROVED' })).status).toBe(404);

      expect(titles(await list('learner'))).toContain(`${resourceTitlePrefix} mentor-pending`); // now approved
      expect(titles(await list('learner'))).not.toContain(`${resourceTitlePrefix} mentor2-pending`);
    });

    test('isComplete is reported per signed-in user and updates when a resource is completed', async () => {
      const before = (await list('learner')).body.data.resources.find((r) => r.id === mineId);
      expect(before.isComplete).toBe(false);
      expect((await request(app).post(`/api/v1/resources/${mineId}/complete`).set(as('learner'))).status).toBe(200);
      expect((await list('learner')).body.data.resources.find((r) => r.id === mineId).isComplete).toBe(true);
      expect((await list('other')).body.data.resources.find((r) => r.id === mineId).isComplete).toBe(false);
      expect((await list(null)).body.data.resources.find((r) => r.id === mineId).isComplete).toBeUndefined();
    });

    test('a mentor can delete only their own upload', async () => {
      expect((await request(app).delete(`/api/v1/resources/${mineId}`).set(as('mentor2'))).status).toBe(403);
      expect((await request(app).delete(`/api/v1/resources/${mineId}`).set(as('mentor'))).status).toBe(200);
    });
  });
});
