/**
 * Generic HTTP connector engine: executes the operations described by a connector definition
 * (see presets.js) — authentication, request templating, response mapping, status normalization
 * and webhook signature checks. Provider-specific code never lives here, only in connector data.
 */
const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { render, renderFirst, getPath, isEmpty } = require('./template');

const TIMEOUT_MS = parseInt(process.env.INTEGRATIONS_HTTP_TIMEOUT_MS, 10) || 20000;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

class ConnectorError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'ConnectorError';
    Object.assign(this, details);
  }
}

// ── SSRF guard: connectors are configured by tenant admins, so they must not reach internal hosts ──
function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = address.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80');
}

async function assertPublicUrl(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { throw new ConnectorError(`URL invalide : ${rawUrl || '(vide)'}`); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new ConnectorError(`Protocole non autorisé : ${url.protocol}`);
  if (process.env.INTEGRATIONS_ALLOW_PRIVATE_HOSTS === 'true') return url;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => {
    throw new ConnectorError(`Hôte introuvable : ${host}`);
  })).map(a => a.address);
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new ConnectorError(`Hôte non autorisé (réseau privé) : ${host}`);
  }
  return url;
}

/**
 * Request signature header: HMAC of a rendered payload, e.g. NOKASH
 *   sign: { header, secret, payload: '{{reference}}:{{amount}}', format: 't={{timestamp}},s={{signature}}' }
 */
function signRequest(sign, ctx) {
  const secret = render(sign.secret, ctx);
  if (isEmpty(secret) || !sign.header) return {};
  const algo = sign.algorithm === 'sha512' ? 'sha512' : 'sha256';
  const signature = crypto.createHmac(algo, String(secret)).update(String(render(sign.payload, ctx) ?? '')).digest(sign.encoding === 'base64' ? 'base64' : 'hex');
  const value = render(sign.format || '{{signature}}', { ...ctx, signature, timestamp: Math.floor(Date.now() / 1000) });
  return { [sign.header]: value };
}

// ── HTTP ──
function encodeForm(obj) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null) continue;
    params.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  return params;
}

async function httpRequest(spec, ctx, extraHeaders = {}) {
  const method = String(spec.method || 'POST').toUpperCase();
  if (!METHODS.includes(method)) throw new ConnectorError(`Méthode HTTP non supportée : ${method}`);

  const url = await assertPublicUrl(render(spec.url, ctx));
  const query = spec.query ? render(spec.query, ctx) : null;
  if (query) for (const [k, v] of Object.entries(query)) url.searchParams.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));

  const headers = { Accept: 'application/json', ...extraHeaders, ...(spec.headers ? render(spec.headers, ctx) : {}) };
  if (spec.basic) {
    const { username = '', password = '' } = render(spec.basic, ctx);
    headers.Authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  }

  let body;
  if (spec.body !== undefined && method !== 'GET') {
    const rendered = render(spec.body, ctx);
    if ((spec.content_type || 'json') === 'form') {
      body = encodeForm(rendered);
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else {
      body = typeof rendered === 'string' ? rendered : JSON.stringify(rendered);
      headers['Content-Type'] = 'application/json';
    }
  }
  if (spec.sign) Object.assign(headers, signRequest(spec.sign, ctx));
  for (const k of Object.keys(headers)) if (isEmpty(headers[k])) delete headers[k];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { method, headers, body, signal: controller.signal, redirect: 'manual' });
  } catch (err) {
    throw new ConnectorError(err.name === 'AbortError'
      ? `Délai dépassé (${TIMEOUT_MS / 1000} s) en appelant ${url.host}`
      : `Appel à ${url.host} impossible : ${err.cause?.code || err.message}`);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text().catch(() => '');
  let parsed = text;
  if (text) { try { parsed = JSON.parse(text); } catch { /* keep raw text */ } }
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    response: parsed,
    headers: Object.fromEntries(res.headers.entries())
  };
}

// ── Auth ──
const tokenCache = new Map(); // `${integrationId}:${version}` → { token, expiresAt }

async function authHeaders(integration, ctx) {
  const auth = integration.connector.auth || { type: 'none' };
  switch (auth.type || 'none') {
    case 'none':
      return {};
    case 'bearer':
      return { Authorization: `Bearer ${render(auth.token, ctx)}` };
    case 'basic': {
      const user = render(auth.username, ctx) || '';
      const pass = render(auth.password, ctx) || '';
      return { Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}` };
    }
    case 'header':
      return { [auth.header || 'Authorization']: render(auth.value, ctx) };
    case 'token': {
      const cacheKey = `${integration.id}:${integration.version}`;
      const cached = tokenCache.get(cacheKey);
      let token = cached && cached.expiresAt > Date.now() ? cached.token : null;
      if (!token) {
        if (!auth.request) throw new ConnectorError('Authentification "token" sans requête de jeton');
        const res = await httpRequest(auth.request, ctx);
        const rctx = { ...ctx, response: res.response, http_status: res.status };
        token = res.ok ? render(auth.token, rctx) : null;
        if (isEmpty(token)) {
          throw new ConnectorError(`Échec de l'authentification (HTTP ${res.status})`, { httpStatus: res.status, response: res.response });
        }
        const expiresIn = Number(render(auth.expires_in, rctx)) || Number(auth.ttl_seconds) || 3000;
        // Renew one minute early so a token never expires in flight
        tokenCache.set(cacheKey, { token, expiresAt: Date.now() + Math.max(expiresIn - 60, 30) * 1000 });
      }
      return { [auth.header || 'Authorization']: auth.scheme === '' ? token : `${auth.scheme || 'Bearer'} ${token}` };
    }
    default:
      throw new ConnectorError(`Type d'authentification inconnu : ${auth.type}`);
  }
}

function checkSuccess(rule, rctx, httpOk) {
  if (!httpOk) return false;
  if (!rule) return true;
  const value = render(rule.value, rctx);
  if (rule.present) return !isEmpty(value);
  if (Array.isArray(rule.in)) {
    const v = String(value ?? '').trim().toLowerCase();
    return rule.in.some(x => String(x).trim().toLowerCase() === v);
  }
  return true;
}

/**
 * Run one operation (initiate / status / send).
 * Returns { ok, httpStatus, response, outputs } — never throws for provider-side failures,
 * throws ConnectorError for configuration / network problems.
 */
async function runOperation(integration, name, vars) {
  const spec = integration.connector.operations?.[name];
  if (!spec) throw new ConnectorError(`Opération "${name}" non configurée pour ce connecteur`);

  const ctx = { ...vars, settings: integration.settings, secrets: integration.secrets, base_url: integration.baseUrl };
  let headers = await authHeaders(integration, ctx);
  let res = await httpRequest(spec, ctx, headers);

  // Cached token revoked / expired early: retry once with a fresh one
  if ((res.status === 401 || res.status === 403) && integration.connector.auth?.type === 'token') {
    tokenCache.delete(`${integration.id}:${integration.version}`);
    headers = await authHeaders(integration, ctx);
    res = await httpRequest(spec, ctx, headers);
  }

  const rctx = { ...ctx, response: res.response, response_headers: res.headers, http_status: res.status };
  const outputs = {};
  for (const [key, tpl] of Object.entries(spec.outputs || {})) {
    const v = Array.isArray(tpl) ? renderFirst(tpl, rctx) : render(tpl, rctx);
    if (!isEmpty(v)) outputs[key] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
  const ok = checkSuccess(spec.success, rctx, res.ok);
  if (!ok && !outputs.error) outputs.error = `HTTP ${res.status}`;
  return { ok, httpStatus: res.status, response: res.response, outputs };
}

/** Map a provider status string to pending | success | failed | cancelled. */
function normalizeStatus(raw, statusMap = {}) {
  if (isEmpty(raw)) return 'pending';
  const v = String(raw).trim().toLowerCase();
  for (const status of ['success', 'failed', 'cancelled']) {
    if ((statusMap[status] || []).some(x => String(x).trim().toLowerCase() === v)) return status;
  }
  return 'pending';
}

/**
 * Verify an incoming webhook. Returns { valid, reason }.
 * `allowUnsigned` lets a connector without a configured secret through when the caller will
 * confirm the event with a status call anyway.
 */
function verifyWebhookSignature(integration, { rawBody, body, headers, query }, { allowUnsigned = false } = {}) {
  const sig = integration.connector.webhook?.signature || { type: 'none' };
  if (!sig.type || sig.type === 'none') return { valid: true };

  const ctx = { settings: integration.settings, secrets: integration.secrets };
  const secret = render(sig.secret, ctx);
  if (isEmpty(secret)) return allowUnsigned ? { valid: true } : { valid: false, reason: 'Webhook secret not configured' };

  const header = (sig.header || '').toLowerCase();
  let provided = String((header && headers[header]) || '');
  // Header carrying several values, e.g. "t=1763634062,s=5f0c…": keep the one named by `param`
  if (sig.param && sig.type !== 'query_token') {
    const parts = Object.fromEntries(provided.split(',').map(p => p.trim().split('=')).filter(p => p.length >= 2).map(([k, ...v]) => [k, v.join('=')]));
    provided = parts[sig.param] || '';
  }
  const safeEqual = (a, b) => {
    const ba = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  };

  switch (sig.type) {
    case 'hmac_sha256':
    case 'hmac_sha512': {
      const algo = sig.type === 'hmac_sha256' ? 'sha256' : 'sha512';
      const digest = crypto.createHmac(algo, String(secret)).update(rawBody || '').digest(sig.encoding === 'base64' ? 'base64' : 'hex');
      const expected = `${sig.prefix || ''}${digest}`;
      return safeEqual(provided, expected) || safeEqual(provided.toLowerCase(), expected.toLowerCase())
        ? { valid: true } : { valid: false, reason: 'Invalid signature' };
    }
    case 'hmac_fields': {
      // HMAC of selected body fields joined by a separator, missing values written "null" (NOKASH)
      let parsed = body;
      if (!parsed || typeof parsed !== 'object') { try { parsed = JSON.parse(rawBody || '{}'); } catch { parsed = {}; } }
      const signed = (sig.fields || []).map(f => {
        const v = getPath(parsed, f);
        return v === undefined || v === null ? 'null' : String(v);
      }).join(sig.separator ?? ':');
      const algo = sig.algorithm === 'sha512' ? 'sha512' : 'sha256';
      const expected = crypto.createHmac(algo, String(secret)).update(signed).digest(sig.encoding === 'base64' ? 'base64' : 'hex');
      return safeEqual(provided, expected) || safeEqual(provided.toLowerCase(), expected.toLowerCase())
        ? { valid: true } : { valid: false, reason: 'Invalid signature' };
    }
    case 'header_equals':
      return safeEqual(provided, secret) ? { valid: true } : { valid: false, reason: 'Invalid signature header' };
    case 'query_token':
      return safeEqual(String(query?.[sig.param || 'token'] || ''), secret) ? { valid: true } : { valid: false, reason: 'Invalid token' };
    default:
      return { valid: false, reason: `Unknown signature type: ${sig.type}` };
  }
}

/** Pull reference / provider_reference / status out of a webhook event. */
function extractWebhookFields(integration, event) {
  const wh = integration.connector.webhook || {};
  const ctx = { body: event.body || {}, query: event.query || {}, headers: event.headers || {}, settings: integration.settings };
  const pick = (tpl) => {
    const v = renderFirst(tpl, ctx);
    return isEmpty(v) ? null : String(v);
  };
  return { reference: pick(wh.reference), providerReference: pick(wh.provider_reference), status: pick(wh.status) };
}

const clearTokenCache = (integrationId) => {
  for (const key of tokenCache.keys()) if (key.startsWith(`${integrationId}:`)) tokenCache.delete(key);
};

module.exports = {
  ConnectorError,
  runOperation,
  normalizeStatus,
  verifyWebhookSignature,
  extractWebhookFields,
  assertPublicUrl,
  isPrivateAddress,
  clearTokenCache,
  METHODS
};
