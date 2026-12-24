/**
 * One real HTTP server per test file, bound to 127.0.0.1 before any test runs.
 *
 * Why: by default supertest starts a throw-away server on a random port for every request and then talks to
 * 127.0.0.1:<port>. That server listens on the wildcard address, and on macOS the operating system will give it a
 * port number that another program (an IDE helper, a dev server) already holds on 127.0.0.1 specifically. The
 * request is then answered by that other program, which showed up as rare, unrelated-looking failures in a long run
 * (a 404 where the app had logged a 403, a 200 where a 4xx was expected). A server bound to 127.0.0.1 itself cannot
 * be given a port that is taken there.
 *
 * How: supertest calls http.createServer(app) and only listens if the server has no address yet. We create that
 * server ourselves, once, already listening, and hand it back whenever supertest asks for a server for our app.
 * Test files that never use the app are unaffected (the app is loaded lazily and failures to load are ignored).
 */
const http = require('http');

const realCreateServer = http.createServer;
let shared = null; // { app, server }

http.createServer = function createServer(...args) {
  if (shared && args[0] === shared.app) return shared.server;
  return realCreateServer.apply(this, args);
};

beforeAll(async () => {
  let app;
  try {
    app = require('./src/app');
  } catch {
    return; // a unit test with its own environment; it will not use supertest on the app
  }
  const server = realCreateServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  shared = { app, server };
});

afterAll(async () => {
  if (shared) {
    await new Promise((resolve) => shared.server.close(resolve));
    shared = null;
  }
  http.createServer = realCreateServer;
});
