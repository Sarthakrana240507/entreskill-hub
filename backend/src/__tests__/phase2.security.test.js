/**
 * Phase 2 — authentication, authorization and security tests.
 * See docs/BUG_TRACKER.md for the finding IDs (A2…A11, D1) referenced below.
 * Runs against the isolated test database enforced by jest.setup.js.
 */
const crypto = require('crypto');
const request = require('supertest');

const stamp = Date.now();
const password = 'StrongPass1';
const UUID = '00000000-0000-4000-8000-000000000000';

describe('Phase 2 — authentication & authorization', () => {
  let app;
  let prisma;
  let logger;
  const emails = [];
  const tokens = {}; // role -> access token
  const users = {}; // role -> user
  let skillId;

  const auth = (role) => ({ Authorization: `Bearer ${tokens[role]}` });

  async function register(label, extra = {}) {
    const email = `p2_${label}_${stamp}@example.com`;
    emails.push(email);
    const res = await request(app).post('/api/v1/auth/register').send({ name: `P2 ${label}`, email, password, ...extra });
    expect(res.status).toBe(201);
    return { ...res.body.data, email };
  }

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');
    logger = require('../config/logger');

    const user = await register('user');
    tokens.USER = user.accessToken;
    users.USER = user.user;

    const admin = await register('admin');
    await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
    tokens.ADMIN = admin.accessToken; // role is read from the DB per request, no re-login needed
    users.ADMIN = admin.user;

    // MENTOR through the real workflow: apply -> admin approves
    const mentor = await register('mentor');
    users.MENTOR = mentor.user;
    tokens.MENTOR = mentor.accessToken;
    // Own fixture: the test must not depend on whatever seed data a database happens to have.
    const skill = await prisma.skill.upsert({
      where: { name: `P2 Fixture Skill ${stamp}` },
      create: { name: `P2 Fixture Skill ${stamp}`, category: 'Test' },
      update: {},
    });
    skillId = skill.id;
    const applied = await request(app)
      .post('/api/v1/mentors/apply')
      .set(auth('MENTOR'))
      .send({
        headline: 'Experienced test mentor',
        bio: 'I have been mentoring small business owners for many years and love it.',
        yearsExperience: 5,
        expertiseSkillIds: [skillId],
      });
    expect(applied.status).toBe(201);
    users.MENTOR.profileId = applied.body.data.mentorProfile.id;
    const approved = await request(app)
      .patch(`/api/v1/mentors/${users.MENTOR.profileId}/review`)
      .set(auth('ADMIN'))
      .send({ status: 'APPROVED' });
    expect(approved.status).toBe(200);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.skill.deleteMany({ where: { name: `P2 Fixture Skill ${stamp}` } });
    await prisma.$disconnect();
  });

  // ---------------------------------------------------------------- A2
  describe('A2: no self-service role escalation at registration', () => {
    test.each(['ADMIN', 'MENTOR'])('registering with role=%s still creates a plain USER', async (role) => {
      const created = await register(`esc_${role}`, { role });
      expect(created.user.role).toBe('USER');
      const stored = await prisma.user.findUnique({ where: { id: created.user.id } });
      expect(stored.role).toBe('USER');
    });

    test('a self-registered "mentor" cannot use mentor-only endpoints', async () => {
      const created = await register('esc_mentor2', { role: 'MENTOR' });
      const res = await request(app).get('/api/v1/mentors/me/mentees').set({ Authorization: `Bearer ${created.accessToken}` });
      expect(res.status).toBe(403);
    });
  });

  // ---------------------------------------------------------------- A3
  describe('A3: mentor approval/rejection drives the MENTOR role', () => {
    test('an approved applicant became MENTOR and can reach the mentor dashboard immediately', async () => {
      const row = await prisma.user.findUnique({ where: { id: users.MENTOR.id } });
      expect(row.role).toBe('MENTOR');
      const res = await request(app).get('/api/v1/mentors/me/mentees').set(auth('MENTOR'));
      expect(res.status).toBe(200);
    });

    test('approval creates an audit log entry and a notification', async () => {
      const log = await prisma.auditLog.findFirst({ where: { targetId: users.MENTOR.profileId, action: 'MENTOR_APPROVED' } });
      expect(log).not.toBeNull();
      const note = await prisma.notification.findFirst({ where: { userId: users.MENTOR.id } });
      expect(note.title).toMatch(/approved/i);
    });

    test('a later rejection removes the MENTOR role again', async () => {
      const other = await register('rej');
      await request(app)
        .post('/api/v1/mentors/apply')
        .set({ Authorization: `Bearer ${other.accessToken}` })
        .send({ headline: 'Another mentor hopeful', bio: 'A sufficiently long biography for the validation rules here.', yearsExperience: 1, expertiseSkillIds: [skillId] });
      const profile = await prisma.mentorProfile.findUnique({ where: { userId: other.user.id } });
      await request(app).patch(`/api/v1/mentors/${profile.id}/review`).set(auth('ADMIN')).send({ status: 'APPROVED' });
      expect((await prisma.user.findUnique({ where: { id: other.user.id } })).role).toBe('MENTOR');

      await request(app).patch(`/api/v1/mentors/${profile.id}/review`).set(auth('ADMIN')).send({ status: 'REJECTED', rejectionReason: 'Changed our mind' });
      expect((await prisma.user.findUnique({ where: { id: other.user.id } })).role).toBe('USER');
      const res = await request(app).get('/api/v1/mentors/me/mentees').set({ Authorization: `Bearer ${other.accessToken}` });
      expect(res.status).toBe(403);
    });

    test('reviewing an application never changes an ADMIN account’s role', async () => {
      const profile = await prisma.mentorProfile.create({
        data: { userId: users.ADMIN.id, headline: 'Admin also applies', bio: 'x'.repeat(40), yearsExperience: 1, status: 'PENDING' },
      });
      await request(app).patch(`/api/v1/mentors/${profile.id}/review`).set(auth('ADMIN')).send({ status: 'REJECTED', rejectionReason: 'Not needed' });
      expect((await prisma.user.findUnique({ where: { id: users.ADMIN.id } })).role).toBe('ADMIN');
      await prisma.mentorProfile.delete({ where: { id: profile.id } });
    });
  });

  // ---------------------------------------------------------------- role matrix
  describe('role matrix: every guarded endpoint enforces its roles', () => {
    // [method, path, allowed roles]
    const matrix = [
      ['get', '/api/v1/admin/dashboard', ['ADMIN']],
      ['get', '/api/v1/admin/users', ['ADMIN']],
      ['patch', `/api/v1/admin/users/${UUID}/status`, ['ADMIN']],
      ['get', '/api/v1/admin/resources/pending', ['ADMIN']],
      ['get', '/api/v1/admin/reports', ['ADMIN']],
      ['patch', `/api/v1/admin/reports/${UUID}`, ['ADMIN']],
      ['get', '/api/v1/admin/audit-logs', ['ADMIN']],
      ['get', '/api/v1/admin/feedback', ['ADMIN']],
      ['post', '/api/v1/ideas', ['ADMIN']],
      ['patch', `/api/v1/ideas/${UUID}`, ['ADMIN']],
      ['delete', `/api/v1/ideas/${UUID}`, ['ADMIN']],
      ['post', `/api/v1/ideas/${UUID}/roadmap`, ['ADMIN']],
      ['patch', `/api/v1/roadmaps/${UUID}`, ['ADMIN']],
      ['get', '/api/v1/mentors/applications/pending', ['ADMIN']],
      ['patch', `/api/v1/mentors/${UUID}/review`, ['ADMIN']],
      ['get', '/api/v1/mentors/me/mentees', ['MENTOR']],
      ['post', '/api/v1/resources', ['MENTOR', 'ADMIN']],
      ['get', '/api/v1/resources/mine/uploaded', ['MENTOR', 'ADMIN']],
      ['delete', `/api/v1/resources/${UUID}`, ['MENTOR', 'ADMIN']],
      ['patch', `/api/v1/resources/${UUID}/review`, ['ADMIN']],
    ];

    test.each(matrix)('%s %s', async (method, path, allowed) => {
      // anonymous -> 401
      expect((await request(app)[method](path).send({})).status).toBe(401);

      for (const role of ['USER', 'MENTOR', 'ADMIN']) {
        const res = await request(app)[method](path).set(auth(role)).send({});
        if (allowed.includes(role)) {
          // authorized: may still be 404/422 for the dummy payload, but never 401/403
          expect([401, 403]).not.toContain(res.status);
        } else {
          expect(res.status).toBe(403);
          expect(res.body.error.code).toBe('FORBIDDEN');
        }
      }
    });
  });

  // ---------------------------------------------------------------- A4
  test('A4: a user cannot read or mark another user’s notification (IDOR)', async () => {
    const note = await prisma.notification.create({ data: { userId: users.USER.id, title: 'Private', body: 'secret body' } });

    const intruder = await request(app).patch(`/api/v1/notifications/${note.id}/read`).set(auth('MENTOR'));
    expect(intruder.status).toBe(404);
    expect(JSON.stringify(intruder.body)).not.toContain('secret body');
    expect((await prisma.notification.findUnique({ where: { id: note.id } })).isRead).toBe(false);

    const owner = await request(app).patch(`/api/v1/notifications/${note.id}/read`).set(auth('USER'));
    expect(owner.status).toBe(200);
    expect(owner.body.data.notification.isRead).toBe(true);
  });

  // ---------------------------------------------------------------- A5
  describe('A5: authorization state is checked on every request', () => {
    test('a deactivated user’s existing access token stops working immediately, and sessions are revoked', async () => {
      const victim = await register('deact');
      const ok = await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${victim.accessToken}` });
      expect(ok.status).toBe(200);

      const off = await request(app).patch(`/api/v1/admin/users/${victim.user.id}/status`).set(auth('ADMIN')).send({ isActive: false });
      expect(off.status).toBe(200);

      expect((await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${victim.accessToken}` })).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: victim.refreshToken })).status).toBe(401);
      const login = await request(app).post('/api/v1/auth/login').send({ email: victim.email, password });
      expect(login.status).toBe(401);

      await request(app).patch(`/api/v1/admin/users/${victim.user.id}/status`).set(auth('ADMIN')).send({ isActive: true });
      expect((await request(app).post('/api/v1/auth/login').send({ email: victim.email, password })).status).toBe(200);
    });

    test('an admin cannot deactivate their own account', async () => {
      const res = await request(app).patch(`/api/v1/admin/users/${users.ADMIN.id}/status`).set(auth('ADMIN')).send({ isActive: false });
      expect(res.status).toBe(400);
    });

    test('a token claiming a role the user does not hold gets no extra privileges', async () => {
      const { signAccessToken } = require('../utils/token');
      const forged = signAccessToken({ userId: users.USER.id, role: 'ADMIN' });
      const res = await request(app).get('/api/v1/admin/users').set({ Authorization: `Bearer ${forged}` });
      expect(res.status).toBe(403);
    });

    test('a token for a deleted user is rejected', async () => {
      const gone = await register('gone');
      await prisma.user.delete({ where: { id: gone.user.id } });
      expect((await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${gone.accessToken}` })).status).toBe(401);
    });

    test('malformed, tampered and refresh-as-access tokens are rejected with 401', async () => {
      expect((await request(app).get('/api/v1/auth/me').set({ Authorization: 'Bearer not.a.jwt' })).status).toBe(401);
      expect((await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${tokens.USER.slice(0, -3)}abc` })).status).toBe(401);
      const login = await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password });
      expect((await request(app).get('/api/v1/auth/me').set({ Authorization: `Bearer ${login.body.data.refreshToken}` })).status).toBe(401);
      expect((await request(app).get('/api/v1/auth/me').set({ Authorization: 'Basic abc' })).status).toBe(401);
    });
  });

  // ---------------------------------------------------------------- A6 / D1
  describe('A6 / D1: refresh-token storage and lifecycle', () => {
    test('only a SHA-256 hash is stored, never the raw token; expiry matches the JWT', async () => {
      const login = await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password });
      const { refreshToken } = login.body.data;

      const raw = await prisma.$queryRaw`SELECT 1 FROM refresh_tokens WHERE "tokenHash" = ${refreshToken}`;
      expect(raw).toHaveLength(0);

      const hash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
      expect(row).not.toBeNull();

      const exp = JSON.parse(Buffer.from(refreshToken.split('.')[1], 'base64url').toString()).exp;
      expect(row.expiresAt.getTime()).toBe(exp * 1000);
      expect(JSON.parse(Buffer.from(refreshToken.split('.')[1], 'base64url').toString()).role).toBeUndefined();
    });

    test('reusing a rotated (revoked) refresh token revokes the whole token family', async () => {
      const login = await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password });
      const first = login.body.data.refreshToken;

      const rotated = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first });
      expect(rotated.status).toBe(200);
      const second = rotated.body.data.refreshToken;

      // attacker replays the old token
      expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first })).status).toBe(401);
      // ...which burns the legitimate holder's newer token too
      expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: second })).status).toBe(401);
    });

    test('logout revokes the refresh token', async () => {
      const login = await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password });
      const { refreshToken } = login.body.data;
      expect((await request(app).post('/api/v1/auth/logout').send({ refreshToken })).status).toBe(200);
      expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken })).status).toBe(401);
    });

    test('logout without a body is harmless', async () => {
      expect((await request(app).post('/api/v1/auth/logout')).status).toBe(200);
    });

    test('expired refresh rows are purged on the next login', async () => {
      await prisma.refreshToken.create({
        data: { tokenHash: `expired-${stamp}`, userId: users.USER.id, expiresAt: new Date(Date.now() - 1000) },
      });
      await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password });
      expect(await prisma.refreshToken.findUnique({ where: { tokenHash: `expired-${stamp}` } })).toBeNull();
    });

    test('change-password revokes every session and the new password works', async () => {
      const c = await register('chpw');
      const bad = await request(app).patch('/api/v1/auth/change-password').set({ Authorization: `Bearer ${c.accessToken}` }).send({ currentPassword: 'WrongPass1', newPassword: 'NewStrong2' });
      expect(bad.status).toBe(400);
      const same = await request(app).patch('/api/v1/auth/change-password').set({ Authorization: `Bearer ${c.accessToken}` }).send({ currentPassword: password, newPassword: password });
      expect(same.status).toBe(422);
      const ok = await request(app).patch('/api/v1/auth/change-password').set({ Authorization: `Bearer ${c.accessToken}` }).send({ currentPassword: password, newPassword: 'NewStrong2' });
      expect(ok.status).toBe(200);

      expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: c.refreshToken })).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/login').send({ email: c.email, password })).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/login').send({ email: c.email, password: 'NewStrong2' })).status).toBe(200);
    });
  });

  // ---------------------------------------------------------------- credentials & enumeration
  describe('credential handling', () => {
    test('password hashes never appear in any response body', async () => {
      const responses = [
        await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password }),
        await request(app).get('/api/v1/auth/me').set(auth('USER')),
        await request(app).get('/api/v1/admin/users?limit=100').set(auth('ADMIN')),
        await request(app).get('/api/v1/mentors'),
      ];
      for (const r of responses) {
        expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
      }
    });

    test('passwords are stored as bcrypt hashes', async () => {
      const row = await prisma.user.findUnique({ where: { id: users.USER.id } });
      expect(row.passwordHash).toMatch(/^\$2[aby]\$12\$/);
      expect(row.passwordHash).not.toContain(password);
    });

    test('unknown email and wrong password are indistinguishable', async () => {
      const unknown = await request(app).post('/api/v1/auth/login').send({ email: `nobody_${stamp}@example.com`, password });
      const wrong = await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password: 'WrongPass1' });
      expect(unknown.status).toBe(401);
      expect(wrong.status).toBe(401);
      expect(unknown.body.error.message).toBe(wrong.body.error.message);
    });

    test('a deactivated account does not reveal its status to someone without the password', async () => {
      const u = await register('deact2');
      await prisma.user.update({ where: { id: u.user.id }, data: { isActive: false } });
      const wrong = await request(app).post('/api/v1/auth/login').send({ email: u.email, password: 'WrongPass1' });
      expect(wrong.body.error.message).toBe('Invalid email or password');
    });

    test.each([
      ['short', 'Ab1'],
      ['no uppercase', 'alllowercase1'],
      ['no digit', 'NoDigitsHere'],
      ['over bcrypt’s 72-byte limit', `A1${'x'.repeat(80)}`],
    ])('registration rejects a weak password (%s)', async (_label, weak) => {
      const res = await request(app).post('/api/v1/auth/register').send({ name: 'Weak', email: `weak_${Date.now()}_${Math.random()}@example.com`, password: weak });
      expect(res.status).toBe(422);
    });

    test('emails are case-insensitive and normalized', async () => {
      const email = `P2_Case_${stamp}@Example.COM`;
      emails.push(email.toLowerCase());
      expect((await request(app).post('/api/v1/auth/register').send({ name: 'Case', email, password })).status).toBe(201);
      expect((await request(app).post('/api/v1/auth/register').send({ name: 'Case', email: email.toLowerCase(), password })).status).toBe(409);
      expect((await request(app).post('/api/v1/auth/login').send({ email: email.toUpperCase(), password })).status).toBe(200);
    });

    test('profile endpoints only expose the caller’s own data', async () => {
      const me = await request(app).get('/api/v1/auth/me').set(auth('USER'));
      expect(me.body.data.user.id).toBe(users.USER.id);
      const mine = await request(app).get('/api/v1/roadmaps/progress/mine').set(auth('MENTOR'));
      expect(mine.body.data.userRoadmaps.every((r) => r.userId === users.MENTOR.id)).toBe(true);
    });
  });

  // ---------------------------------------------------------------- headers / CORS / errors
  describe('HTTP hardening', () => {
    test('security headers are set and x-powered-by is hidden', async () => {
      const res = await request(app).get('/health');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBeDefined();
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    test('CORS allows the configured origin and not others', async () => {
      const allowed = await request(app).get('/health').set('Origin', 'http://localhost:3000');
      expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');
      const denied = await request(app).get('/health').set('Origin', 'https://evil.example');
      expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    });

    test('oversized JSON bodies are rejected', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(2 * 1024 * 1024) });
      expect(res.status).toBe(413);
    });

    test('malformed JSON returns a 4xx error envelope, not a stack trace', async () => {
      const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email": ');
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(res.body.success).toBe(false);
      expect(JSON.stringify(res.body)).not.toMatch(/node_modules|at \w+ \(/);
    });

    test('unexpected server errors do not leak stack traces outside development', async () => {
      const spy = jest.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(new Error('boom: db password=hunter2'));
      const res = await request(app).post('/api/v1/auth/login').send({ email: `p2_user_${stamp}@example.com`, password });
      spy.mockRestore();
      expect(res.status).toBe(500);
      expect(res.body.error.stack).toBeUndefined(); // NODE_ENV=test is not "development"
    });
  });

  // ---------------------------------------------------------------- log redaction
  describe('log redaction', () => {
    test('JWTs, bcrypt hashes, bearer values and password fields are scrubbed', () => {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiIxMjMifQ.c2lnbmF0dXJlX3ZhbHVl';
      const hash = '$2b$12$' + 'a'.repeat(53);
      const text = `token=${jwt} hash=${hash} Authorization: Bearer abc.def.ghi {"password":"hunter2","email":"a@b.co"} passwordHash: "${hash}"`;
      const out = logger.redact(text);
      expect(out).not.toContain(jwt);
      expect(out).not.toContain(hash);
      expect(out).not.toContain('abc.def.ghi');
      expect(out).not.toContain('hunter2');
      expect(out).toContain('a@b.co'); // non-sensitive fields are left alone
    });
  });
});
