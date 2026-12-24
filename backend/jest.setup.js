/**
 * Jest environment bootstrap + safety guard.
 *
 * Integration tests create and delete real rows, so they must NEVER run against
 * a development, staging or production database. This file:
 *   1. loads backend/.env.test (git-ignored) if present,
 *   2. picks TEST_DATABASE_URL (or an already-exported DATABASE_URL, e.g. in CI),
 *   3. refuses to continue unless the target is a local database whose name
 *      contains "test",
 *   4. forces DATABASE_URL to that value so nothing can fall back to backend/.env.
 */
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '.env.test') });

const rawUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;

function fail(reason) {
  throw new Error(
    `[jest.setup] Refusing to run tests: ${reason}\n` +
      '  Set TEST_DATABASE_URL (see backend/.env.test.example) to a LOCAL database whose name contains "test",\n' +
      '  e.g. postgresql://user@localhost:5432/entreskill_hub_test?schema=public'
  );
}

if (!rawUrl) fail('no TEST_DATABASE_URL (or DATABASE_URL) is set.');

let parsed;
try {
  parsed = new URL(rawUrl);
} catch (err) {
  fail('the database URL is not a valid URL.');
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const dbName = parsed.pathname.replace(/^\//, '');

if (!LOCAL_HOSTS.has(parsed.hostname)) fail(`database host "${parsed.hostname}" is not local.`);
if (!/test/i.test(dbName)) fail(`database name "${dbName}" does not contain "test".`);

process.env.DATABASE_URL = rawUrl;
process.env.NODE_ENV = 'test';

// Close each client connection instead of keeping it alive (Node's default): the tests open a short-lived
// server per file and there is nothing to gain from reusing sockets. See jest.setupAfterEnv.js for the rest.
require('http').globalAgent.keepAlive = false;
