/**
 * WhatsApp Service — Meta WhatsApp Cloud API.
 *
 * Configuration, first found:
 *   1. the active WhatsApp connector of the platform (console superadmin → Intégrations),
 *   2. the env below.
 *
 * Env:
 *   WHATSAPP_API_TOKEN          permanent access token (system user)
 *   WHATSAPP_PHONE_NUMBER_ID    sender phone number id
 *   WHATSAPP_API_URL            optional, defaults to DEFAULT_API_URL
 *   WHATSAPP_VERIFY_TOKEN / WHATSAPP_APP_SECRET   webhook verification and signature
 *   WHATSAPP_TEMPLATE_VACCINE_REMINDER / _VACCINE_OVERDUE / _APPOINTMENT_REMINDER   approved template names
 *   WHATSAPP_TEMPLATE_LANGUAGES languages the templates were approved in, first = fallback (default "fr,en")
 *
 * Business-initiated messages (reminders) must use a template approved by Meta: pass `template`.
 * Free text (`message` only) is delivered only inside the 24h window after the client wrote to us.
 * Meta accepts a message to a number that has no WhatsApp and reports the failure later through the
 * status webhook (see reminderService.handleWhatsAppStatus).
 *
 * The connector is read from the database by refreshConfig() (cached one minute, reset when a connector is
 * saved); the synchronous accessors below use what was last loaded. Async entry points call refreshConfig().
 */
const logger = require('./logger');
const { normalizePhone } = require('./smsService');

// Lazy: integrationStore loads presets and the HTTP engine, which this module does not need at load time
const store = () => require('./integrations/integrationStore');

// Graph API versions are retired about two years after release (v20.0 was removed in September 2026)
const DEFAULT_API_URL = 'https://graph.facebook.com/v26.0';
const CACHE_TTL_MS = 60 * 1000;

let cache = { at: 0, generation: -1, integration: null };

function configFromEnv() {
  const env = process.env;
  return {
    source: 'env',
    apiUrl: env.WHATSAPP_API_URL || DEFAULT_API_URL,
    token: env.WHATSAPP_API_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    verifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
    appSecret: env.WHATSAPP_APP_SECRET || '',
    templates: {
      vaccine: env.WHATSAPP_TEMPLATE_VACCINE_REMINDER || '',
      overdue: env.WHATSAPP_TEMPLATE_VACCINE_OVERDUE || '',
      appointment: env.WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER || ''
    },
    languages: env.WHATSAPP_TEMPLATE_LANGUAGES || 'fr,en'
  };
}

function configFromIntegration(integration) {
  const s = integration.settings || {};
  const secrets = integration.secrets || {};
  return {
    source: 'integration',
    integrationId: integration.id,
    apiUrl: s.api_url || DEFAULT_API_URL,
    token: secrets.access_token || '',
    phoneNumberId: s.phone_number_id || '',
    verifyToken: secrets.verify_token || '',
    appSecret: secrets.app_secret || '',
    templates: {
      vaccine: s.template_vaccine_reminder || '',
      overdue: s.template_vaccine_overdue || '',
      appointment: s.template_appointment_reminder || ''
    },
    languages: s.template_languages || 'fr,en'
  };
}

/** Current configuration (connector last loaded by refreshConfig, else env). */
function getConfig() {
  return cache.integration ? configFromIntegration(cache.integration) : configFromEnv();
}

/** Reload the platform connector when the cache is stale. Never throws (env is used on error). */
async function refreshConfig() {
  let generation = 0;
  try {
    generation = store().cacheGeneration();
    if (cache.generation === generation && cache.at > Date.now() - CACHE_TTL_MS) return getConfig();
    const integration = await store().resolveIntegration('whatsapp', null);
    cache = { at: Date.now(), generation, integration };
  } catch (err) {
    logger.error(`[WhatsApp] connector lookup failed, using env config: ${err.message}`);
    cache = { at: Date.now(), generation, integration: null };
  }
  return getConfig();
}

function isWhatsAppConfigured() {
  const config = getConfig();
  return !!(config.token && config.phoneNumberId);
}

/** Language to request a template in: `lang` when the templates exist in it, otherwise the first configured one. */
function templateLanguage(lang) {
  const langs = String(getConfig().languages || 'fr,en').split(',').map(l => l.trim()).filter(Boolean);
  return langs.includes(lang) ? lang : (langs[0] || 'fr');
}

// Meta rejects empty parameters and parameters with new lines, tabs or more than 4 consecutive spaces
const templateParam = (value) => String(value ?? '').replace(/\s+/g, ' ').trim() || '-';

/**
 * @param {Object} params
 * @param {string} params.to
 * @param {string} [params.message]  free-text body
 * @param {{ name: string, language?: string, params?: string[] }} [params.template]  approved template
 * Never throws: returns { sent, messageId?, reason? }.
 */
async function sendWhatsApp({ to, message, template }) {
  const config = await refreshConfig();
  if (!config.token || !config.phoneNumberId) {
    logger.warn('WhatsApp not configured — add the WhatsApp connector in the superadmin console or set WHATSAPP_API_TOKEN and WHATSAPP_PHONE_NUMBER_ID');
    return { sent: false, reason: 'WhatsApp not configured' };
  }
  const phone = normalizePhone(to);
  if (!phone) return { sent: false, reason: `Invalid phone number: ${to}` };

  const payload = { messaging_product: 'whatsapp', to: phone.slice(1) };
  if (template && template.name) {
    payload.type = 'template';
    payload.template = {
      name: template.name,
      language: { code: template.language || 'fr' },
      components: template.params && template.params.length
        ? [{ type: 'body', parameters: template.params.map(text => ({ type: 'text', text: templateParam(text) })) }]
        : undefined
    };
  } else {
    payload.type = 'text';
    payload.text = { body: message };
  }

  try {
    const res = await fetch(`${config.apiUrl}/${config.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.messages?.[0]?.id) return { sent: true, provider: 'whatsapp', messageId: body.messages[0].id, to: phone };
    const reason = body.error ? `${body.error.code ? body.error.code + ' ' : ''}${body.error.message}` : `HTTP ${res.status}`;
    logger.warn(`[WhatsApp] not sent to ${phone}: ${reason}`);
    return { sent: false, provider: 'whatsapp', reason };
  } catch (err) {
    logger.error(`[WhatsApp] request failed: ${err.message}`);
    return { sent: false, provider: 'whatsapp', reason: err.message };
  }
}

/**
 * Check a connector against Meta without sending anything: reads the sender number.
 * Returns { ok, message }.
 */
async function checkConnection(integration) {
  const config = configFromIntegration(integration);
  if (!config.token || !config.phoneNumberId) return { ok: false, message: 'Token ou Phone Number ID manquant' };
  try {
    const res = await fetch(
      `${config.apiUrl}/${config.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,name_status`,
      { headers: { Authorization: `Bearer ${config.token}` } }
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, message: `Meta : ${body.error ? `${body.error.code} ${body.error.message}` : `HTTP ${res.status}`}` };
    const missing = Object.entries(config.templates).filter(([k, v]) => k !== 'overdue' && !v).map(([k]) => k);
    return {
      ok: true,
      message: `Connecté : ${body.display_phone_number || '?'} (${body.verified_name || 'nom non vérifié'}`
        + `${body.quality_rating ? `, qualité ${body.quality_rating}` : ''}${body.name_status ? `, nom ${body.name_status}` : ''})`
        + (missing.length ? `. Modèles manquants : ${missing.join(', ')} (rappels WhatsApp inactifs sans eux)` : '')
    };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

module.exports = { sendWhatsApp, isWhatsAppConfigured, templateLanguage, templateParam, getConfig, refreshConfig, checkConnection };
