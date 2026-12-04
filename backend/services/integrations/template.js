/**
 * Tiny template language used by connector definitions.
 *
 *   "{{reference}}"                      → value of ctx.reference (keeps its type when it is the whole string)
 *   "Bearer {{secrets.api_key}}"         → string interpolation
 *   "{{response.data[0].id}}"            → dot / [index] paths
 *   "{{amount | int | string}}"          → filters, applied left to right
 *   "{{customer_email | default:a@b.c}}" → fallback when empty ("default:$other.path" reads another variable)
 *
 * Filters: int, number, string, upper, lower, trim, digits, alnum, urlencode, base64, json, default:<value|$path>,
 *          map:<from>=<to>;<from>=<to> (unknown values give '').
 * In objects, a key whose value is a single expression that resolves to undefined / null / '' is dropped,
 * so optional provider fields are not sent empty.
 */

const EXPR = /\{\{\s*([^}]+?)\s*\}\}/g;
const WHOLE = /^\{\{\s*([^}]+?)\s*\}\}$/;

function getPath(obj, path) {
  if (obj === undefined || obj === null || !path) return undefined;
  const parts = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur === undefined || cur === null) return undefined;
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') return undefined;
    cur = cur[part];
  }
  return cur;
}

const isEmpty = (v) => v === undefined || v === null || v === '';

function applyFilter(value, filter, ctx) {
  const idx = filter.indexOf(':');
  const name = (idx === -1 ? filter : filter.slice(0, idx)).trim();
  const arg = idx === -1 ? undefined : filter.slice(idx + 1).trim();
  switch (name) {
    case 'int': return isEmpty(value) ? value : Math.round(Number(value));
    case 'number': return isEmpty(value) ? value : Number(value);
    case 'string': return isEmpty(value) ? value : String(value);
    case 'upper': return isEmpty(value) ? value : String(value).toUpperCase();
    case 'lower': return isEmpty(value) ? value : String(value).toLowerCase();
    case 'trim': return isEmpty(value) ? value : String(value).trim();
    case 'digits': return isEmpty(value) ? value : String(value).replace(/\D/g, '');
    // Letters (accented included), digits and single spaces only
    case 'alnum': return isEmpty(value) ? value : String(value).replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/ +/g, ' ').trim();
    case 'map': {
      if (isEmpty(value)) return value;
      const pairs = Object.fromEntries(String(arg || '').split(';').map(p => p.split('=').map(x => x.trim())));
      return Object.prototype.hasOwnProperty.call(pairs, String(value)) ? pairs[String(value)] : '';
    }
    case 'urlencode': return isEmpty(value) ? value : encodeURIComponent(String(value));
    case 'base64': return isEmpty(value) ? value : Buffer.from(String(value)).toString('base64');
    case 'json': return JSON.stringify(value === undefined ? null : value);
    case 'default':
      if (!isEmpty(value)) return value;
      return arg && arg.startsWith('$') ? getPath(ctx, arg.slice(1)) : arg;
    default: throw new Error(`Unknown template filter: ${name}`);
  }
}

function evaluate(expr, ctx) {
  const [path, ...filters] = expr.split('|');
  return filters.reduce((v, f) => applyFilter(v, f, ctx), getPath(ctx, path.trim()));
}

/** Render a template (string, array or object) against ctx. */
function render(tpl, ctx) {
  if (typeof tpl === 'string') {
    const whole = tpl.match(WHOLE);
    if (whole) return evaluate(whole[1], ctx);
    return tpl.replace(EXPR, (_, expr) => {
      const v = evaluate(expr, ctx);
      return isEmpty(v) ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
    });
  }
  if (Array.isArray(tpl)) return tpl.map(item => render(item, ctx));
  if (tpl && typeof tpl === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(tpl)) {
      const rendered = render(value, ctx);
      if (typeof value === 'string' && WHOLE.test(value) && isEmpty(rendered)) continue;
      out[key] = rendered;
    }
    return out;
  }
  return tpl;
}

/** Render a list of candidate templates and return the first non-empty result. */
function renderFirst(candidates, ctx) {
  for (const tpl of [].concat(candidates || [])) {
    const v = render(tpl, ctx);
    if (!isEmpty(v)) return v;
  }
  return undefined;
}

module.exports = { render, renderFirst, getPath, isEmpty };
