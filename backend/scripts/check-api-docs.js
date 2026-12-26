/* Compares the routes the API really registers with the operations documented in src/docs/paths.yaml.
 * Usage: node scripts/check-api-docs.js     (exit 1 when they differ; also enforced by the apiDocs test) */
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'x'.repeat(40);
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'y'.repeat(40);
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://unused@localhost:5432/unused';

const routes = require('../src/routes');
const swaggerSpec = require('../src/config/swagger');
const { listRoutes, listDocumentedOperations } = require('../src/utils/listRoutes');

const registered = listRoutes(routes);
const documented = listDocumentedOperations(swaggerSpec.paths);
const missing = registered.filter((r) => !documented.includes(r));
const stale = documented.filter((d) => !registered.includes(d));

console.log(`${registered.length} routes registered, ${documented.length} operations documented.`);
if (missing.length) console.log(`\nRegistered but not documented (${missing.length}):\n  ${missing.join('\n  ')}`);
if (stale.length) console.log(`\nDocumented but not registered (${stale.length}):\n  ${stale.join('\n  ')}`);
if (!missing.length && !stale.length) console.log('No gaps.');
process.exit(missing.length || stale.length ? 1 : 0);
