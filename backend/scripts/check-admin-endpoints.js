/**
 * Cross-checks every API call made by the admin app against the routes the backend really exposes.
 * Fails (exit 1) when the admin calls a method + path that no Express route matches.
 *
 * Usage: node scripts/check-admin-endpoints.js   (run from backend/, no DB needed)
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(32);
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'y'.repeat(32);

const fs = require('fs');
const path = require('path');

const ADMIN_SRC = path.resolve(__dirname, '../../admin/src');

// ── Backend: walk the Express router tree ──
function mountPath(layer) {
  if (layer.path !== undefined) return layer.path; // Express 5
  const src = layer.regexp && layer.regexp.source;
  if (!src || src === '^\\/?$' || src === '^\\/?(?=\\/|$)') return '';
  return src
    .replace('^\\/', '/')
    .replace('\\/?(?=\\/|$)', '')
    .replace(/\(\?:\(\[\^\\\/]\+\?\)\)/g, ':param')
    .replace(/\\\//g, '/');
}

function collectRoutes(stack, prefix, out) {
  for (const layer of stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
        for (const p of paths) out.push({ method: method.toUpperCase(), path: (prefix + p).replace(/\/+$/, '') || '/' });
      }
    } else if (layer.name === 'router' && layer.handle && layer.handle.stack) {
      collectRoutes(layer.handle.stack, prefix + mountPath(layer), out);
    }
  }
  return out;
}

// A call segment 'X' comes from a template expression and may match any route segment
function matches(routePath, callPath) {
  const r = routePath.split('/');
  const c = callPath.split('/');
  if (r.length !== c.length) return false;
  return r.every((seg, i) => seg === c[i] || seg.startsWith(':') || c[i] === 'X');
}

// ── Admin: extract api.<method>(`...`) calls ──
function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(jsx?|tsx?)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const CALL_RE = /api\.(get|post|put|delete|patch|upload|download)\(\s*([`'"])(.+?)\2/g;

function collectAdminCalls() {
  const calls = [];
  for (const file of walk(ADMIN_SRC)) {
    const src = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = CALL_RE.exec(src))) {
      const [, fn, , raw] = m;
      const line = src.slice(0, m.index).split('\n').length;
      const method = { upload: 'POST', download: 'GET' }[fn] || fn.toUpperCase();
      // Template expressions become a single path segment; query strings are dropped
      let p = raw.replace(/\$\{[^}]+\}/g, 'X').split('?')[0];
      if (!p.startsWith('/')) continue; // fully dynamic endpoint, cannot be checked statically
      calls.push({ method, path: '/api' + p.replace(/\/+$/, ''), raw, file: path.relative(ADMIN_SRC, file), line });
    }
    // api.send(endpoint, 'METHOD', ...) — online-only mutations
    const SEND_RE = /api\.send\(\s*([`'"])(.+?)\1\s*,\s*['"](\w+)['"]/g;
    while ((m = SEND_RE.exec(src))) {
      const [, , raw, method] = m;
      const line = src.slice(0, m.index).split('\n').length;
      const p = raw.replace(/\$\{[^}]+\}/g, 'X').split('?')[0];
      if (!p.startsWith('/')) continue;
      calls.push({ method: method.toUpperCase(), path: '/api' + p.replace(/\/+$/, ''), raw, file: path.relative(ADMIN_SRC, file), line });
    }
    // endpoint={`...`} props: DownloadButton (GET), RecordAction (method="post|put", DELETE by default),
    // ActiveToggle (DELETE to deactivate, PUT to reactivate)
    const DL_RE = /endpoint=\{`([^`]+)`\}/g;
    while ((m = DL_RE.exec(src))) {
      const line = src.slice(0, m.index).split('\n').length;
      const tagStart = src.lastIndexOf('<', m.index);
      const tag = (src.slice(tagStart + 1).match(/^\w+/) || [''])[0];
      const element = src.slice(tagStart, src.indexOf('>', m.index) + 1);
      const methods = tag === 'RecordAction' ? [((element.match(/method="(\w+)"/) || [])[1] || 'delete').toUpperCase()]
        : tag === 'ActiveToggle' ? ['DELETE', 'PUT'] : ['GET'];
      for (const method of methods) {
        calls.push({ method, path: '/api' + m[1].replace(/\$\{[^}]+\}/g, 'X').split('?')[0], raw: m[1], file: path.relative(ADMIN_SRC, file), line });
      }
    }
  }
  return calls;
}

// ── Compare ──
const app = require('../server');
const routes = collectRoutes(app._router.stack, '', []);
const calls = collectAdminCalls();

const missing = calls.filter(c => !routes.some(r => r.method === c.method && matches(r.path, c.path)));

console.log(`Backend routes: ${routes.length} — admin API calls: ${calls.length}`);
if (missing.length) {
  console.error(`\n✖ ${missing.length} admin call(s) without a matching backend route:\n`);
  for (const c of missing) console.error(`  ${c.method.padEnd(6)} ${c.raw.padEnd(55)} ${c.file}:${c.line}`);
  process.exit(1);
}
console.log('✔ Every admin API call matches a backend route.');
process.exit(0);
