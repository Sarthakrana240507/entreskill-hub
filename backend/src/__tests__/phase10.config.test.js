/** Defaults that matter in production when the matching environment variable is not set. */
describe('configuration defaults', () => {
  const load = (env) => {
    const saved = { ...process.env };
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    let config;
    jest.isolateModules(() => {
      // Do not read a developer's local .env: this checks the defaults written in the code.
      jest.doMock('dotenv', () => ({ config: () => ({}) }));
      config = require('../config/env');
    });
    process.env = saved;
    return config;
  };

  test('the per-IP limit leaves room for a whole classroom on one connection', () => {
    expect(load({ RATE_LIMIT_MAX: undefined }).rateLimit.max).toBe(600);
  });

  test('RATE_LIMIT_MAX still overrides it', () => {
    expect(load({ RATE_LIMIT_MAX: '50' }).rateLimit.max).toBe(50);
  });

  test('the stricter login and register limits are unchanged', () => {
    const { rateLimit } = load({ AUTH_LOGIN_MAX: undefined, AUTH_REGISTER_MAX: undefined });
    expect(rateLimit.loginMax).toBe(10);
    expect(rateLimit.registerMax).toBe(20);
  });
});
