/**
 * WhatsApp Service — Meta WhatsApp Cloud API.
 *
 * Env:
 *   WHATSAPP_API_TOKEN          permanent access token (system user)
 *   WHATSAPP_PHONE_NUMBER_ID    sender phone number id
 *   WHATSAPP_API_URL            optional, defaults to DEFAULT_API_URL
 *   WHATSAPP_TEMPLATE_LANGUAGES languages the templates were approved in, first = fallback (default "fr,en")
 *
 * Business-initiated messages (reminders) must use a template approved by Meta: pass `template`.
 * Free text (`message` only) is delivered only inside the 24h window after the client wrote to us.
 * Meta accepts a message to a number that has no WhatsApp and reports the failure later through the
 * status webhook (see reminderService.handleWhatsAppStatus).
 */
const logger = require('./logger');
const { normalizePhone } = require('./smsService');

// Graph API versions are retired about two years after release (v20.0 was removed in September 2026)
const DEFAULT_API_URL = 'https://graph.facebook.com/v26.0';

function isWhatsAppConfigured() {
  return !!(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/** Language to request a template in: `lang` when the templates exist in it, otherwise the first configured one. */
function templateLanguage(lang) {
  const langs = (process.env.WHATSAPP_TEMPLATE_LANGUAGES || 'fr,en').split(',').map(l => l.trim()).filter(Boolean);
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
  if (!isWhatsAppConfigured()) {
    logger.warn('WhatsApp not configured — set WHATSAPP_API_TOKEN and WHATSAPP_PHONE_NUMBER_ID');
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
    const res = await fetch(`${process.env.WHATSAPP_API_URL || DEFAULT_API_URL}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_API_TOKEN}`, 'Content-Type': 'application/json' },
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

module.exports = { sendWhatsApp, isWhatsAppConfigured, templateLanguage, templateParam };
