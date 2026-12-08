/**
 * Loading, resolving and validating connectors stored in rv_integration.
 */
const crypto = require('crypto');
const db = require('../../config/db');
const logger = require('../logger');
const { getPreset } = require('./presets');
const { encryptSecrets, decryptSecrets, maskSecret } = require('./secretBox');
const { render } = require('./template');
const { METHODS, clearTokenCache } = require('./httpConnector');

const publicApiUrl = () => (process.env.PUBLIC_API_URL || 'https://api.recallvet.com').replace(/\/+$/, '');
// Payment connectors receive payment notifications; SMS connectors receive client replies ("OUI").
// WhatsApp has a single callback URL, set once in the Meta app (checked with the verify token and app secret).
const webhookUrl = (row) => (row.category === 'whatsapp'
  ? `${publicApiUrl()}/api/webhooks/messaging/whatsapp`
  : `${publicApiUrl()}/api/webhooks/${row.category === 'sms' ? 'messaging/sms' : 'payments'}/${row.webhook_token}`);
const newWebhookToken = () => crypto.randomBytes(24).toString('hex');

const parseJson = (v) => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return null; }
};

/** DB row → runtime connector (secrets decrypted, effective connector and base URL resolved). */
function hydrate(row) {
  const preset = getPreset(row.provider);
  const settings = parseJson(row.settings) || {};
  let secrets = {};
  try {
    secrets = decryptSecrets(row.secrets);
  } catch (err) {
    logger.error(`[integrations] cannot decrypt secrets of connector #${row.id}: ${err.message}`);
  }
  const connector = parseJson(row.connector) || preset?.connector || {};
  const baseUrl = settings.base_url || preset?.base_urls?.[row.environment] || '';
  return {
    id: row.id,
    tenantId: row.tenant_id,
    category: row.category,
    provider: row.provider,
    name: row.name,
    environment: row.environment,
    isActive: !!row.is_active,
    flow: connector.flow || preset?.flow || 'push',
    version: new Date(row.updated_at || 0).getTime(),
    webhookToken: row.webhook_token,
    preset,
    settings,
    secrets,
    connector,
    baseUrl
  };
}

/** Row as returned by the API: secrets masked, never decrypted values. */
function toPublic(row) {
  const preset = getPreset(row.provider);
  let maskedSecrets = {};
  try {
    maskedSecrets = Object.fromEntries(Object.entries(decryptSecrets(row.secrets)).map(([k, v]) => [k, maskSecret(v)]));
  } catch {
    maskedSecrets = { _error: 'Secrets illisibles : la clé de chiffrement a changé, ressaisissez-les.' };
  }
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    category: row.category,
    provider: row.provider,
    provider_label: preset?.label || row.provider,
    name: row.name,
    environment: row.environment,
    is_active: !!row.is_active,
    is_default: !!row.is_default,
    settings: parseJson(row.settings) || {},
    secrets: maskedSecrets,
    connector: parseJson(row.connector),
    uses_custom_connector: !!parseJson(row.connector),
    webhook_url: webhookUrl(row),
    last_test_at: row.last_test_at,
    last_test_status: row.last_test_status,
    last_test_message: row.last_test_message,
    balance: row.balance === null || row.balance === undefined ? null : Number(row.balance),
    balance_at: row.balance_at || null,
    low_balance: !!row.low_balance_alerted_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

// Small per-process cache for "is there an active SMS connector for this tenant?" (reminder jobs ask per row)
const activeCache = new Map();
const ACTIVE_TTL_MS = 60 * 1000;
// Bumped on every connector change, so other caches (WhatsApp configuration) know they are stale
let generation = 0;
const invalidateCache = () => { activeCache.clear(); generation++; };
const cacheGeneration = () => generation;

// Categories with a platform-level connector used by every clinic
const PLATFORM_CATEGORIES = ['sms', 'whatsapp'];

/**
 * Pick the connector to use: an explicit id (must belong to the tenant), else the tenant default,
 * else (SMS only) the platform default. Returns a hydrated connector or null.
 */
async function resolveIntegration(category, tenantId, integrationId = null) {
  if (integrationId) {
    const [rows] = await db.query(
      'SELECT * FROM rv_integration WHERE id = ? AND category = ? AND is_active = 1 AND (tenant_id = ? OR (tenant_id IS NULL AND category IN (\'sms\', \'whatsapp\')))',
      [integrationId, category, tenantId || 0]
    );
    return rows.length ? hydrate(rows[0]) : null;
  }
  if (tenantId) {
    const [rows] = await db.query(
      'SELECT * FROM rv_integration WHERE tenant_id = ? AND category = ? AND is_active = 1 ORDER BY is_default DESC, id ASC LIMIT 1',
      [tenantId, category]
    );
    if (rows.length) return hydrate(rows[0]);
  }
  if (!PLATFORM_CATEGORIES.includes(category)) return null;
  const [rows] = await db.query(
    'SELECT * FROM rv_integration WHERE tenant_id IS NULL AND category = ? AND is_active = 1 ORDER BY is_default DESC, id ASC LIMIT 1',
    [category]
  );
  return rows.length ? hydrate(rows[0]) : null;
}

async function hasActiveIntegration(category, tenantId) {
  const key = `${category}:${tenantId || 0}`;
  const hit = activeCache.get(key);
  if (hit && hit.at > Date.now() - ACTIVE_TTL_MS) return hit.value;
  let value = false;
  try {
    const [[row]] = await db.query(
      `SELECT COUNT(*) AS n FROM rv_integration
       WHERE category = ? AND is_active = 1 AND (tenant_id = ? ${PLATFORM_CATEGORIES.includes(category) ? 'OR tenant_id IS NULL' : ''})`,
      [category, tenantId || 0]
    );
    value = Number(row?.n) > 0;
  } catch (err) {
    logger.error(`[integrations] availability check failed: ${err.message}`);
  }
  activeCache.set(key, { value, at: Date.now() });
  return value;
}

// ── Validation of what the admin form sends ──
const TEMPLATE_PROBE = new Proxy({}, { get: () => 'x' });

function probeTemplates(value, path, errors) {
  if (typeof value === 'string') {
    try { render(value, TEMPLATE_PROBE); } catch (err) { errors.push(`${path} : ${err.message}`); }
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) probeTemplates(v, `${path}.${k}`, errors);
  }
}

function validateConnector(connector, category) {
  const errors = [];
  if (!connector || typeof connector !== 'object' || Array.isArray(connector)) return ['Le connecteur doit être un objet JSON'];
  if (JSON.stringify(connector).length > 50000) errors.push('Connecteur trop volumineux (50 Ko max)');

  const required = category === 'payment' ? ['initiate'] : ['send'];
  const ops = connector.operations || {};
  for (const op of required) if (!ops[op]) errors.push(`Opération "${op}" obligatoire`);
  for (const [name, spec] of Object.entries(ops)) {
    if (!spec || typeof spec !== 'object') { errors.push(`Opération "${name}" invalide`); continue; }
    if (!spec.url || typeof spec.url !== 'string') errors.push(`Opération "${name}" : URL obligatoire`);
    if (spec.method && !METHODS.includes(String(spec.method).toUpperCase())) errors.push(`Opération "${name}" : méthode ${spec.method} non supportée`);
    if (spec.content_type && !['json', 'form'].includes(spec.content_type)) errors.push(`Opération "${name}" : type de contenu json ou form`);
  }
  const authTypes = ['none', 'bearer', 'basic', 'header', 'token'];
  if (connector.auth && !authTypes.includes(connector.auth.type || 'none')) errors.push(`Authentification inconnue : ${connector.auth.type}`);
  if (connector.auth?.type === 'token' && !connector.auth.request?.url) errors.push('Authentification par jeton : URL de la requête de jeton obligatoire');
  const sigTypes = ['none', 'hmac_sha256', 'hmac_sha512', 'hmac_fields', 'header_equals', 'query_token'];
  const sig = connector.webhook?.signature;
  if (sig && !sigTypes.includes(sig.type || 'none')) errors.push(`Signature webhook inconnue : ${sig.type}`);
  if (sig?.type === 'hmac_fields' && (!Array.isArray(sig.fields) || !sig.fields.length)) errors.push('Signature HMAC de champs : liste des champs obligatoire');
  if (category === 'payment' && !ops.status && !connector.webhook) {
    errors.push('Configurez au moins l\'opération "status" ou le webhook pour connaître l\'issue des paiements');
  }
  probeTemplates(connector, 'connecteur', errors);
  return errors;
}

/** Validate settings / secrets against the preset fields. `existingSecrets` = already stored values. */
function validateFields(preset, settings, secrets, existingSecrets = {}) {
  const errors = [];
  for (const field of preset.fields || []) {
    if (!field.required) continue;
    const value = field.secret
      ? (secrets[field.key] !== undefined && secrets[field.key] !== '' ? secrets[field.key] : existingSecrets[field.key])
      : settings[field.key];
    if (value === undefined || value === null || String(value).trim() === '') errors.push(`Champ obligatoire : ${field.label}`);
    if (field.type === 'select' && value && field.options && !field.options.some(o => o.value === value)) {
      errors.push(`Valeur invalide pour ${field.label}`);
    }
  }
  return errors;
}

/**
 * Merge submitted secrets with the stored ones: '' / undefined keeps the stored value, null removes it.
 */
/**
 * Store the credit a gateway reported. Returns true when the low-credit alert must go out now:
 * credit just went below `threshold` and no alert was sent since the last top-up.
 * updated_at is kept as is: it versions the connector configuration (token cache key).
 */
async function recordBalance(integrationId, balance, threshold) {
  await db.query(
    `UPDATE rv_integration SET balance = ?, balance_at = NOW(), updated_at = updated_at,
       low_balance_alerted_at = IF(? >= ?, NULL, low_balance_alerted_at)
     WHERE id = ?`,
    [balance, balance, threshold, integrationId]
  );
  if (balance >= threshold) return false;
  const [result] = await db.query(
    'UPDATE rv_integration SET low_balance_alerted_at = NOW(), updated_at = updated_at WHERE id = ? AND low_balance_alerted_at IS NULL',
    [integrationId]
  );
  return result.affectedRows === 1;
}

function mergeSecrets(existing, submitted) {
  const out = { ...existing };
  for (const [k, v] of Object.entries(submitted || {})) {
    if (v === null) delete out[k];
    else if (v !== undefined && v !== '' && !/^•+/.test(String(v))) out[k] = String(v);
  }
  return out;
}

module.exports = {
  hydrate,
  toPublic,
  resolveIntegration,
  hasActiveIntegration,
  invalidateCache,
  cacheGeneration,
  validateConnector,
  validateFields,
  mergeSecrets,
  recordBalance,
  encryptSecrets,
  decryptSecrets,
  newWebhookToken,
  webhookUrl,
  publicApiUrl,
  clearTokenCache
};
