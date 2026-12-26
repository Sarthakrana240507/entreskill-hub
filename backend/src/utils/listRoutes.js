/**
 * Lists every route a router registers as "METHOD /path" (Express-style ":id" written as OpenAPI "{id}").
 * Used by the API-documentation check so the OpenAPI file cannot silently fall behind the code.
 */
function mountPath(layer) {
  // Express 4 keeps a router's mount path only inside its regexp, e.g. /^\/auth\/?(?=\/|$)/i
  const source = layer.regexp.source;
  if (source === '^\\/?(?=\\/|$)') return '';
  const m = source.match(/^\^((?:\\\/[^\\/?()]+)+)\\\/\?\(\?=\\\/\|\$\)$/);
  if (!m) throw new Error(`Cannot read the mount path from ${source}`);
  return m[1].replace(/\\\//g, '/');
}

function walk(stack, prefix, out) {
  for (const layer of stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        if (layer.route.methods[method]) out.add(`${method.toUpperCase()} ${(prefix + layer.route.path).replace(/(.)\/$/, '$1')}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}'));
      }
    } else if (layer.name === 'router' && layer.handle.stack) {
      walk(layer.handle.stack, prefix + mountPath(layer), out);
    }
  }
}

function listRoutes(router) {
  const out = new Set();
  walk(router.stack, '', out);
  return [...out].sort();
}

/** "METHOD /path" for every operation in an OpenAPI `paths` object. */
function listDocumentedOperations(paths) {
  const out = new Set();
  const methods = ['get', 'post', 'put', 'patch', 'delete'];
  for (const [p, ops] of Object.entries(paths || {})) {
    for (const m of methods) if (ops[m]) out.add(`${m.toUpperCase()} ${p}`);
  }
  return [...out].sort();
}

module.exports = { listRoutes, listDocumentedOperations };
