/* Writes docs/API_REFERENCE.md from the OpenAPI spec (src/docs/paths.yaml), so the Markdown reference cannot drift.
 * Usage: node scripts/generate-api-reference.js          (npm run docs:generate)
 * A test fails when the committed file is out of date. */
const fs = require('fs');
const path = require('path');
const { renderApiReference } = require('../src/utils/renderApiReference');

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
const swaggerSpec = require('../src/config/swagger');

const out = path.join(__dirname, '..', '..', 'docs', 'API_REFERENCE.md');
fs.writeFileSync(out, renderApiReference(swaggerSpec));
console.log(`Wrote ${path.relative(process.cwd(), out)}`);
