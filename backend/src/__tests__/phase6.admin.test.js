/**
 * Phase 6 — admin dashboard and management.
 *
 * Covers: dashboard figures checked against the database, paginated/filterable admin lists,
 * the audit trail (actor, action, target, time) for every admin action, feedback and report
 * management, and role enforcement on every admin route.
 *
 * The suite runs with --runInBand, so global counts do not move between two reads inside this file.
 */
const request = require('supertest');

const UUID = '00000000-0000-4000-8000-000000000000';

describe('Phase 6: admin dashboard and management', () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = 'Password1';
  const emails = [];
  const ideaIds = [];
  const resourceIds = [];
  const reportIds = [];

  let app;
  let prisma;
  const acct = {};
  const as = (label) => ({ Authorization: `Bearer ${acct[label].token}` });

  async function register(label) {
    const email = `p6_${label}_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: `P6 ${label}`, email, password });
    expect(res.status).toBe(201);
    acct[label] = { id: res.body.data.user.id, token: res.body.data.accessToken, email };
  }

  const step = (order) => ({ order, phase: 'VALIDATION', title: `Step ${order}`, description: `Description of step ${order}.`, estDays: 2 });
  const ideaBody = (n, extra = {}) => ({
    title: `P6 Idea ${stamp} ${n}`,
    summary: 'A short summary of at least ten characters.',
    description: 'A longer description of the business idea for testing purposes.',
    difficulty: 'BEGINNER',
    estimatedCostMin: 1000,
    estimatedCostMax: 5000,
    category: 'P6Test',
    skillIds: [],
    interestIds: [],
    ...extra,
  });

  const auditFor = (targetId, action) =>
    prisma.auditLog.findFirst({ where: { targetId, action }, orderBy: { createdAt: 'desc' } });

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');

    await register('admin');
    await prisma.user.update({ where: { id: acct.admin.id }, data: { role: 'ADMIN' } });
    await register('learner');
    await register('learner2');
    await register('mentor');
    await prisma.user.update({ where: { id: acct.mentor.id }, data: { role: 'MENTOR' } });
  });

  afterAll(async () => {
    await prisma.report.deleteMany({ where: { id: { in: reportIds } } });
    await prisma.resource.deleteMany({ where: { id: { in: resourceIds } } });
    await prisma.businessIdea.deleteMany({ where: { id: { in: ideaIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: Object.values(acct).map((a) => a.id) } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  // ------------------------------------------------------------------ access
  describe('only admins can use the admin API', () => {
    const routes = [
      ['get', '/api/v1/admin/dashboard'],
      ['get', '/api/v1/admin/users'],
      ['get', '/api/v1/admin/reports'],
      ['get', '/api/v1/admin/audit-logs'],
      ['get', '/api/v1/admin/feedback'],
      ['get', '/api/v1/admin/resources/pending'],
      ['patch', `/api/v1/admin/reports/${UUID}`],
      ['patch', `/api/v1/admin/users/${UUID}/status`],
    ];

    test.each(routes)('%s %s: anonymous 401, learner 403, mentor 403', async (method, path) => {
      expect((await request(app)[method](path).send({})).status).toBe(401);
      expect((await request(app)[method](path).set(as('learner')).send({})).status).toBe(403);
      expect((await request(app)[method](path).set(as('mentor')).send({})).status).toBe(403);
    });
  });

  // ------------------------------------------------------------------ dashboard
  describe('dashboard figures match the database', () => {
    const get = async () => (await request(app).get('/api/v1/admin/dashboard').set(as('admin'))).body.data;

    test('every figure equals an independent count', async () => {
      const d = await get();
      const [users, inactive, admins, mentors, learners, approved, pending, suspended, published, drafts, pendingRes, openReports,
        rmTotal, rmDone, rmProgress, fbCount] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { isActive: false } }),
        prisma.user.count({ where: { role: 'ADMIN' } }),
        prisma.user.count({ where: { role: 'MENTOR' } }),
        prisma.user.count({ where: { role: 'USER' } }),
        prisma.mentorProfile.count({ where: { status: 'APPROVED' } }),
        prisma.mentorProfile.count({ where: { status: 'PENDING' } }),
        prisma.mentorProfile.count({ where: { status: 'SUSPENDED' } }),
        prisma.businessIdea.count({ where: { isPublished: true } }),
        prisma.businessIdea.count({ where: { isPublished: false } }),
        prisma.resource.count({ where: { status: 'PENDING' } }),
        prisma.report.count({ where: { status: 'OPEN' } }),
        prisma.userRoadmap.count(),
        prisma.userRoadmap.count({ where: { status: 'COMPLETED' } }),
        prisma.userRoadmap.count({ where: { status: 'IN_PROGRESS' } }),
        prisma.feedback.count(),
      ]);

      expect(d.totalUsers).toBe(users);
      expect(d.usersByRole).toEqual({ USER: learners, MENTOR: mentors, ADMIN: admins });
      expect(d.inactiveUsers).toBe(inactive);
      expect(d.totalMentors).toBe(approved);
      expect(d.pendingMentors).toBe(pending);
      expect(d.suspendedMentors).toBe(suspended);
      expect(d.publishedIdeas).toBe(published);
      expect(d.draftIdeas).toBe(drafts);
      expect(d.totalIdeas).toBe(published + drafts);
      expect(d.pendingResources).toBe(pendingRes);
      expect(d.openReports).toBe(openReports);
      expect(d.totalRoadmapsStarted).toBe(rmTotal);
      expect(d.totalRoadmapsCompleted).toBe(rmDone);
      expect(d.roadmapsInProgress).toBe(rmProgress);
      expect(d.roadmapCompletionRate).toBe(rmTotal ? Math.round((rmDone / rmTotal) * 100) : 0);
      expect(d.feedbackCount).toBe(fbCount);
    });

    test('registering, drafting an idea and filing a report each move exactly the right figures', async () => {
      const before = await get();

      await register('counted');
      const draft = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody('draft', { isPublished: false }));
      const live = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody('live'));
      ideaIds.push(draft.body.data.idea.id, live.body.data.idea.id);
      const report = await prisma.report.create({ data: { filedById: acct.learner.id, targetType: 'USER', targetId: acct.mentor.id, reason: 'Counting reports for the dashboard' } });
      reportIds.push(report.id);

      const after = await get();
      expect(after.totalUsers).toBe(before.totalUsers + 1);
      expect(after.usersByRole.USER).toBe(before.usersByRole.USER + 1);
      expect(after.draftIdeas).toBe(before.draftIdeas + 1);
      expect(after.publishedIdeas).toBe(before.publishedIdeas + 1);
      expect(after.totalIdeas).toBe(before.totalIdeas + 2);
      expect(after.openReports).toBe(before.openReports + 1);
    });

    test('roadmap statistics follow learner progress and the completion rate is completed / started', async () => {
      const idea = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody('stats'));
      ideaIds.push(idea.body.data.idea.id);
      const created = await request(app).post(`/api/v1/ideas/${idea.body.data.idea.id}/roadmap`).set(as('admin')).send({ title: 'Stats roadmap', steps: [step(1), step(2)] });
      const roadmapId = created.body.data.roadmap.id;
      const stepIds = created.body.data.roadmap.steps.map((s) => s.id);

      const before = await get();
      const first = await request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set(as('learner'));
      expect(first.status).toBeLessThan(300);
      expect((await request(app).post(`/api/v1/roadmaps/${roadmapId}/start`).set(as('learner2'))).status).toBeLessThan(300);
      const userRoadmapId = first.body.data.userRoadmap.id;

      const started = await get();
      expect(started.totalRoadmapsStarted).toBe(before.totalRoadmapsStarted + 2);
      expect(started.totalRoadmapsCompleted).toBe(before.totalRoadmapsCompleted);

      // learner finishes every step; learner2 stays at zero
      for (const stepId of stepIds) {
        const r = await request(app).patch(`/api/v1/roadmaps/progress/${userRoadmapId}/steps/${stepId}`).set(as('learner')).send({ isComplete: true });
        expect(r.status).toBe(200);
      }
      const done = await get();
      expect(done.totalRoadmapsCompleted).toBe(before.totalRoadmapsCompleted + 1);
      expect(done.totalRoadmapsStarted).toBe(before.totalRoadmapsStarted + 2);
      expect(done.roadmapCompletionRate).toBe(Math.round((done.totalRoadmapsCompleted / done.totalRoadmapsStarted) * 100));
      expect(done.averageRoadmapProgress).toBeGreaterThanOrEqual(0);
      expect(done.averageRoadmapProgress).toBeLessThanOrEqual(100);
    });

    test('feedback count and average rating come from real submissions', async () => {
      const before = await get();
      for (const rating of [5, 3]) {
        expect((await request(app).post('/api/v1/feedback').set(as('learner')).send({ subject: `P6 rating ${rating}`, message: 'Some thoughtful feedback.', rating })).status).toBe(201);
      }
      const after = await get();
      expect(after.feedbackCount).toBe(before.feedbackCount + 2);
      const rows = await prisma.feedback.aggregate({ _avg: { rating: true } });
      expect(after.averageFeedbackRating).toBe(Math.round(rows._avg.rating * 10) / 10);
    });
  });

  // ------------------------------------------------------------------ users
  describe('user management', () => {
    test('role filter, search and pagination agree with the database', async () => {
      const mentors = await request(app).get('/api/v1/admin/users?role=MENTOR&limit=100').set(as('admin'));
      expect(mentors.body.data.users.length).toBeGreaterThan(0);
      expect(mentors.body.data.users.every((u) => u.role === 'MENTOR')).toBe(true);
      expect(mentors.body.data.pagination.total).toBe(await prisma.user.count({ where: { role: 'MENTOR' } }));

      const found = await request(app).get(`/api/v1/admin/users?search=${encodeURIComponent(`p6_learner2_${stamp}`)}`).set(as('admin'));
      expect(found.body.data.users.map((u) => u.id)).toEqual([acct.learner2.id]);

      const total = await prisma.user.count();
      const p1 = await request(app).get('/api/v1/admin/users?limit=2&page=1').set(as('admin'));
      const p2 = await request(app).get('/api/v1/admin/users?limit=2&page=2').set(as('admin'));
      expect(p1.body.data.pagination).toMatchObject({ page: 1, limit: 2, total, totalPages: Math.ceil(total / 2) });
      expect(p1.body.data.users).toHaveLength(2);
      const ids = [...p1.body.data.users, ...p2.body.data.users].map((u) => u.id);
      expect(new Set(ids).size).toBe(ids.length); // no overlap between pages

      expect((await request(app).get('/api/v1/admin/users?role=BOSS').set(as('admin'))).status).toBe(422);
      expect((await request(app).get('/api/v1/admin/users?limit=1000').set(as('admin'))).status).toBe(422);
      expect(JSON.stringify(p1.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    });

    test('deactivating and reactivating writes audit entries with actor, target and time; self and unknown ids are refused', async () => {
      const off = await request(app).patch(`/api/v1/admin/users/${acct.learner2.id}/status`).set(as('admin')).send({ isActive: false });
      expect(off.status).toBe(200);
      const entry = await auditFor(acct.learner2.id, 'DEACTIVATE_USER');
      expect(entry).toMatchObject({ actorId: acct.admin.id, targetType: 'USER', targetId: acct.learner2.id });
      expect(Date.now() - entry.createdAt.getTime()).toBeLessThan(60_000);
      expect((await request(app).patch(`/api/v1/admin/users/${acct.learner2.id}/status`).set(as('admin')).send({ isActive: true })).status).toBe(200);
      expect(await auditFor(acct.learner2.id, 'ACTIVATE_USER')).not.toBeNull();

      const self = await request(app).patch(`/api/v1/admin/users/${acct.admin.id}/status`).set(as('admin')).send({ isActive: false });
      expect(self.status).toBe(400);
      expect((await prisma.user.findUnique({ where: { id: acct.admin.id } })).isActive).toBe(true);
      expect((await request(app).patch(`/api/v1/admin/users/${UUID}/status`).set(as('admin')).send({ isActive: false })).status).toBe(404);
      expect((await request(app).patch(`/api/v1/admin/users/${acct.learner2.id}/status`).set(as('admin')).send({ isActive: 'no' })).status).toBeGreaterThanOrEqual(400);
    });
  });

  // ------------------------------------------------------------------ audit trail
  describe('every admin action leaves an audit entry', () => {
    let idea;
    let roadmapId;
    let resource;

    test('idea create, update and delete', async () => {
      const created = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody('audited'));
      idea = created.body.data.idea;
      ideaIds.push(idea.id);
      expect(await auditFor(idea.id, 'IDEA_CREATED')).toMatchObject({ actorId: acct.admin.id, targetType: 'BUSINESS_IDEA', metadata: { title: idea.title } });

      await request(app).patch(`/api/v1/ideas/${idea.id}`).set(as('admin')).send({ isPublished: false, category: 'Changed' });
      const upd = await auditFor(idea.id, 'IDEA_UPDATED');
      expect(upd.actorId).toBe(acct.admin.id);
      expect(upd.metadata.changed).toEqual(expect.arrayContaining(['isPublished', 'category']));
      expect(upd.metadata.published).toBe(false);

      // roadmap create + update
      const rm = await request(app).post(`/api/v1/ideas/${idea.id}/roadmap`).set(as('admin')).send({ title: 'Audited roadmap', steps: [step(1)] });
      roadmapId = rm.body.data.roadmap.id;
      expect(await auditFor(roadmapId, 'ROADMAP_CREATED')).toMatchObject({ actorId: acct.admin.id, targetType: 'ROADMAP' });
      await request(app).patch(`/api/v1/roadmaps/${roadmapId}`).set(as('admin')).send({ title: 'Audited roadmap v2', steps: [{ id: rm.body.data.roadmap.steps[0].id, ...step(1) }, step(2)] });
      expect((await auditFor(roadmapId, 'ROADMAP_UPDATED')).metadata).toMatchObject({ title: 'Audited roadmap v2', steps: 2 });
    });

    test('resource create, review and delete', async () => {
      const made = await request(app).post('/api/v1/resources').set(as('mentor')).send({ title: `P6 Resource ${stamp}`, type: 'ARTICLE', url: 'https://example.com/p6' });
      resource = made.body.data.resource;
      resourceIds.push(resource.id);
      expect(await auditFor(resource.id, 'RESOURCE_CREATED')).toMatchObject({ actorId: acct.mentor.id, metadata: { status: 'PENDING' } });

      await request(app).patch(`/api/v1/resources/${resource.id}/review`).set(as('admin')).send({ status: 'APPROVED' });
      expect(await auditFor(resource.id, 'RESOURCE_APPROVED')).toMatchObject({ actorId: acct.admin.id, targetType: 'RESOURCE' });

      await request(app).delete(`/api/v1/resources/${resource.id}`).set(as('admin'));
      expect(await auditFor(resource.id, 'RESOURCE_DELETED')).toMatchObject({ actorId: acct.admin.id, metadata: { title: resource.title } });
    });

    test('deleting a missing idea is a 404, and a delete is recorded with the idea’s title', async () => {
      expect((await request(app).delete(`/api/v1/ideas/${UUID}`).set(as('admin'))).status).toBe(404);
      const doomed = await request(app).post('/api/v1/ideas').set(as('admin')).send(ideaBody('doomed'));
      const id = doomed.body.data.idea.id;
      expect((await request(app).delete(`/api/v1/ideas/${id}`).set(as('admin'))).status).toBe(200);
      expect(await auditFor(id, 'IDEA_DELETED')).toMatchObject({ actorId: acct.admin.id, metadata: { title: doomed.body.data.idea.title } });
    });

    test('the log lists newest first with actor, action, target name and time; deleted targets keep their name', async () => {
      const res = await request(app).get('/api/v1/admin/audit-logs?limit=100').set(as('admin'));
      expect(res.status).toBe(200);
      const { logs } = res.body.data;
      const times = logs.map((l) => new Date(l.createdAt).getTime());
      expect([...times].sort((a, b) => b - a)).toEqual(times);

      const created = logs.find((l) => l.targetId === idea.id && l.action === 'IDEA_UPDATED');
      expect(created).toMatchObject({ targetLabel: idea.title, targetExists: true });
      expect(created.actor).toMatchObject({ id: acct.admin.id, name: 'P6 admin' });
      expect(created.createdAt).toBeTruthy();

      const deleted = logs.find((l) => l.targetId === resource.id && l.action === 'RESOURCE_DELETED');
      expect(deleted).toMatchObject({ targetLabel: resource.title, targetExists: false });
    });

    test('filters by action, target type and date, and paginates', async () => {
      const byAction = await request(app).get('/api/v1/admin/audit-logs?action=IDEA_CREATED&limit=100').set(as('admin'));
      expect(byAction.body.data.logs.length).toBeGreaterThan(0);
      expect(byAction.body.data.logs.every((l) => l.action === 'IDEA_CREATED')).toBe(true);
      expect(byAction.body.data.pagination.total).toBe(await prisma.auditLog.count({ where: { action: 'IDEA_CREATED' } }));

      const byType = await request(app).get('/api/v1/admin/audit-logs?targetType=ROADMAP&limit=100').set(as('admin'));
      expect(byType.body.data.logs.every((l) => l.targetType === 'ROADMAP')).toBe(true);

      const future = new Date(Date.now() + 86_400_000).toISOString();
      const none = await request(app).get(`/api/v1/admin/audit-logs?from=${encodeURIComponent(future)}`).set(as('admin'));
      expect(none.body.data.logs).toEqual([]);
      const recent = await request(app).get(`/api/v1/admin/audit-logs?from=${encodeURIComponent(new Date(Date.now() - 600_000).toISOString())}`).set(as('admin'));
      expect(recent.body.data.logs.length).toBeGreaterThan(0);

      const total = await prisma.auditLog.count();
      const page = await request(app).get('/api/v1/admin/audit-logs?limit=3&page=2').set(as('admin'));
      expect(page.body.data.logs).toHaveLength(3);
      expect(page.body.data.pagination).toMatchObject({ page: 2, limit: 3, total, totalPages: Math.ceil(total / 3) });

      const meta = byAction.body.data;
      expect(meta.availableActions).toEqual(expect.arrayContaining(['IDEA_CREATED', 'IDEA_UPDATED', 'RESOURCE_DELETED']));
      expect(meta.availableTargetTypes).toEqual(expect.arrayContaining(['BUSINESS_IDEA', 'RESOURCE', 'ROADMAP', 'USER']));

      expect((await request(app).get('/api/v1/admin/audit-logs?from=not-a-date').set(as('admin'))).status).toBe(422);
      expect((await request(app).get(`/api/v1/admin/audit-logs?from=${encodeURIComponent(future)}&to=2020-01-01`).set(as('admin'))).status).toBe(422);
      expect((await request(app).get('/api/v1/admin/audit-logs?limit=500').set(as('admin'))).status).toBe(422);
    });
  });

  // ------------------------------------------------------------------ feedback
  describe('feedback management', () => {
    test('lists feedback with its author, filters by rating, paginates and summarises', async () => {
      for (const rating of [1, 4]) {
        await request(app).post('/api/v1/feedback').set(as('learner2')).send({ subject: `P6 list ${rating}`, message: 'Feedback for the list test.', rating });
      }
      const all = await request(app).get('/api/v1/admin/feedback?limit=100').set(as('admin'));
      expect(all.status).toBe(200);
      const mine = all.body.data.feedback.filter((f) => f.user.id === acct.learner2.id);
      expect(mine).toHaveLength(2);
      expect(mine[0].user).toMatchObject({ name: 'P6 learner2', email: acct.learner2.email });
      expect(all.body.data.summary.total).toBe(await prisma.feedback.count());

      const ones = await request(app).get('/api/v1/admin/feedback?rating=1&limit=100').set(as('admin'));
      expect(ones.body.data.feedback.every((f) => f.rating === 1)).toBe(true);
      expect(ones.body.data.pagination.total).toBe(await prisma.feedback.count({ where: { rating: 1 } }));
      expect(ones.body.data.summary.total).toBe(all.body.data.summary.total); // the summary ignores the filter

      const total = await prisma.feedback.count();
      const page = await request(app).get('/api/v1/admin/feedback?limit=2&page=1').set(as('admin'));
      expect(page.body.data.feedback).toHaveLength(Math.min(2, total));
      expect(page.body.data.pagination.totalPages).toBe(Math.ceil(total / 2));

      expect((await request(app).get('/api/v1/admin/feedback?rating=9').set(as('admin'))).status).toBe(422);
    });
  });

  // ------------------------------------------------------------------ filing reports
  describe('filing a report', () => {
    const file = (label, body) => request(app).post('/api/v1/reports').set(as(label)).send(body);
    const reason = 'This content is misleading and should be checked.';

    test('the target must exist, so reports cannot be filed about nothing', async () => {
      for (const targetType of ['USER', 'MENTOR', 'RESOURCE', 'QUESTION']) {
        expect((await file('learner', { targetType, targetId: UUID, reason })).status).toBe(404);
      }
    });

    test('you cannot report yourself, and anonymous callers are refused', async () => {
      expect((await file('learner', { targetType: 'USER', targetId: acct.learner.id, reason })).status).toBe(400);
      expect((await request(app).post('/api/v1/reports').send({ targetType: 'USER', targetId: acct.learner.id, reason })).status).toBe(401);
    });

    test('a resource report is stored, and the same open report cannot be filed twice', async () => {
      const made = await request(app).post('/api/v1/resources').set(as('mentor')).send({ title: `P6 Reportable ${stamp}`, type: 'ARTICLE', url: 'https://example.com/r' });
      resourceIds.push(made.body.data.resource.id);
      const first = await file('learner2', { targetType: 'RESOURCE', targetId: made.body.data.resource.id, reason });
      expect(first.status).toBe(201);
      reportIds.push(first.body.data.report.id);
      expect(first.body.data.report).toMatchObject({ status: 'OPEN', targetType: 'RESOURCE' });
      expect((await file('learner2', { targetType: 'RESOURCE', targetId: made.body.data.resource.id, reason })).status).toBe(409);
      // someone else may still report it
      const other = await file('learner', { targetType: 'RESOURCE', targetId: made.body.data.resource.id, reason });
      expect(other.status).toBe(201);
      reportIds.push(other.body.data.report.id);
      // and once it is closed the same person may report again
      await request(app).patch(`/api/v1/admin/reports/${first.body.data.report.id}`).set(as('admin')).send({ status: 'DISMISSED' });
      const again = await file('learner2', { targetType: 'RESOURCE', targetId: made.body.data.resource.id, reason });
      expect(again.status).toBe(201);
      reportIds.push(again.body.data.report.id);
    });

    test('a mentor cannot report their own profile', async () => {
      const profile = await prisma.mentorProfile.create({ data: { userId: acct.mentor.id, headline: 'P6 mentor headline', bio: 'x'.repeat(40), yearsExperience: 1, status: 'APPROVED' } });
      expect((await file('mentor', { targetType: 'MENTOR', targetId: profile.id, reason })).status).toBe(400);
      const ok = await file('learner', { targetType: 'MENTOR', targetId: profile.id, reason });
      expect(ok.status).toBe(201);
      reportIds.push(ok.body.data.report.id);
      const listed = await request(app).get('/api/v1/admin/reports?limit=100').set(as('admin'));
      expect(listed.body.data.reports.find((r) => r.id === ok.body.data.report.id).targetLabel).toBe('P6 mentor');
      await prisma.report.deleteMany({ where: { id: ok.body.data.report.id } });
      await prisma.mentorProfile.delete({ where: { id: profile.id } });
    });
  });

  // ------------------------------------------------------------------ reports
  describe('report moderation', () => {
    let reportId;

    beforeAll(async () => {
      const res = await request(app).post('/api/v1/reports').set(as('learner')).send({ targetType: 'USER', targetId: acct.learner2.id, reason: 'This account is posting spam links.' });
      expect(res.status).toBe(201);
      reportId = res.body.data.report.id;
      reportIds.push(reportId);
    });

    test('the queue shows the reporter, a readable target name, per-status counts and pagination', async () => {
      const res = await request(app).get('/api/v1/admin/reports?status=OPEN&limit=100').set(as('admin'));
      expect(res.status).toBe(200);
      const report = res.body.data.reports.find((r) => r.id === reportId);
      expect(report.filedBy).toMatchObject({ id: acct.learner.id });
      expect(report.targetLabel).toBe(`P6 learner2 (${acct.learner2.email})`);
      expect(res.body.data.counts.OPEN).toBe(await prisma.report.count({ where: { status: 'OPEN' } }));
      expect(res.body.data.pagination.total).toBe(res.body.data.counts.OPEN);
      expect((await request(app).get('/api/v1/admin/reports?status=NOPE').set(as('admin'))).status).toBe(422);
    });

    test('a deleted target has no label but the report is still listed', async () => {
      const orphan = await prisma.report.create({ data: { filedById: acct.learner.id, targetType: 'RESOURCE', targetId: UUID, reason: 'A report about something already gone' } });
      reportIds.push(orphan.id);
      const res = await request(app).get('/api/v1/admin/reports?limit=100').set(as('admin'));
      expect(res.body.data.reports.find((r) => r.id === orphan.id).targetLabel).toBeNull();
    });

    test('moving a report to review, then resolving it with a note, is audited and timestamped', async () => {
      const review = await request(app).patch(`/api/v1/admin/reports/${reportId}`).set(as('admin')).send({ status: 'IN_REVIEW' });
      expect(review.status).toBe(200);
      expect(review.body.data.report).toMatchObject({ status: 'IN_REVIEW', resolvedAt: null });

      const done = await request(app).patch(`/api/v1/admin/reports/${reportId}`).set(as('admin')).send({ status: 'RESOLVED', resolutionNote: 'Account warned.' });
      expect(done.body.data.report).toMatchObject({ status: 'RESOLVED', resolutionNote: 'Account warned.' });
      expect(done.body.data.report.resolvedAt).toBeTruthy();

      const entry = await auditFor(reportId, 'REPORT_RESOLVED');
      expect(entry).toMatchObject({ actorId: acct.admin.id, targetType: 'REPORT', metadata: { reportedType: 'USER', note: 'Account warned.' } });
      expect(await auditFor(reportId, 'REPORT_IN_REVIEW')).not.toBeNull();

      const list = await request(app).get('/api/v1/admin/reports?status=RESOLVED&limit=100').set(as('admin'));
      expect(list.body.data.reports.map((r) => r.id)).toContain(reportId);
    });

    test('a note is kept when the status changes without one, an unknown report is 404, bad status is 422', async () => {
      const again = await request(app).patch(`/api/v1/admin/reports/${reportId}`).set(as('admin')).send({ status: 'DISMISSED' });
      expect(again.body.data.report.resolutionNote).toBe('Account warned.');
      expect((await request(app).patch(`/api/v1/admin/reports/${UUID}`).set(as('admin')).send({ status: 'RESOLVED' })).status).toBe(404);
      expect((await request(app).patch(`/api/v1/admin/reports/${reportId}`).set(as('admin')).send({ status: 'OPEN' })).status).toBe(422);
      expect((await request(app).patch(`/api/v1/admin/reports/${reportId}`).set(as('admin')).send({ status: 'RESOLVED', resolutionNote: 'x'.repeat(1001) })).status).toBe(422);
    });
  });
});
