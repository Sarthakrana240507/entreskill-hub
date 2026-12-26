/**
 * The OpenAPI file must describe exactly the routes the server registers.
 * (Run `npm run docs:check` for the same comparison with a readable report.)
 */
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const routes = require('../routes');
const swaggerSpec = require('../config/swagger');
const { listRoutes, listDocumentedOperations } = require('../utils/listRoutes');
const { renderApiReference } = require('../utils/renderApiReference');

describe('API documentation', () => {
  const registered = listRoutes(routes);
  const documented = listDocumentedOperations(swaggerSpec.paths);

  test('the route listing sees the whole API (guards against the listing itself breaking)', () => {
    expect(registered.length).toBeGreaterThan(50);
    expect(registered).toEqual(expect.arrayContaining(['POST /auth/login', 'GET /ideas', 'PATCH /roadmaps/progress/{userRoadmapId}/steps/{stepId}', 'GET /admin/audit-logs']));
  });

  test('every registered route is documented', () => {
    expect(registered.filter((r) => !documented.includes(r))).toEqual([]);
  });

  test('every documented operation is a real route', () => {
    expect(documented.filter((d) => !registered.includes(d))).toEqual([]);
  });

  test('the JSON spec is served and matches the documented operations', async () => {
    const app = require('../app');
    const json = await request(app).get('/api-docs.json');
    expect(json.status).toBe(200);
    expect(Object.keys(json.body.paths)).toEqual(Object.keys(swaggerSpec.paths));
    expect(listDocumentedOperations(json.body.paths)).toEqual(documented);
  });

  test('docs/API_REFERENCE.md is up to date (run `npm run docs:generate` in backend/ if this fails)', () => {
    const file = path.join(__dirname, '..', '..', '..', 'docs', 'API_REFERENCE.md');
    expect(fs.readFileSync(file, 'utf8')).toBe(renderApiReference(swaggerSpec));
  });
});
