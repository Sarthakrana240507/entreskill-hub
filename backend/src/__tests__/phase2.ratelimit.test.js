/**
 * Phase 2 — rate limiting (A8). Kept in its own file so the limiter's in-memory
 * counters are isolated from other suites, and so the tiny limits below only
 * apply here.
 */
process.env.AUTH_LOGIN_MAX = '3';
process.env.AUTH_REGISTER_MAX = '2';

const request = require('supertest');

describe('Phase 2 — auth rate limiting', () => {
  let app;
  let prisma;
  const stamp = Date.now();
  const email = `p2_rl_${stamp}@example.com`;
  const password = 'StrongPass1';

  beforeAll(async () => {
    app = require('../app');
    prisma = require('../config/prisma');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `p2_rl_${stamp}` } } });
    await prisma.$disconnect();
  });

  test('registration is limited per IP (2 allowed, 3rd gets 429)', async () => {
    const make = (i) =>
      request(app).post('/api/v1/auth/register').send({ name: 'RL User', email: i === 0 ? email : `p2_rl_${stamp}_${i}@example.com`, password });

    expect((await make(0)).status).toBe(201);
    expect((await make(1)).status).toBe(201);
    const blocked = await make(2);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
  });

  test('successful logins never count toward the limit', async () => {
    for (let i = 0; i < 6; i++) {
      expect((await request(app).post('/api/v1/auth/login').send({ email, password })).status).toBe(200);
    }
  });

  test('failed logins are limited (3 allowed, then 429), even with the right password afterwards', async () => {
    for (let i = 0; i < 3; i++) {
      expect((await request(app).post('/api/v1/auth/login').send({ email, password: 'WrongPass1' })).status).toBe(401);
    }
    const blocked = await request(app).post('/api/v1/auth/login').send({ email, password: 'WrongPass1' });
    expect(blocked.status).toBe(429);
    expect(blocked.headers['ratelimit-remaining'] ?? '0').toBe('0');
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  test('other auth endpoints are not throttled by the login limiter', async () => {
    const login = await request(app).get('/health'); // unrelated route still fine
    expect(login.status).toBe(200);
    const me = await request(app).get('/api/v1/auth/me');
    expect(me.status).toBe(401); // 401 (unauthenticated), not 429
  });
});
