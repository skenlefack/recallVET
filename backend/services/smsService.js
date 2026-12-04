/**
 * SMS Service.
 *
 * Gateway resolution, per tenant:
 *   1. an active SMS connector of the tenant (Paramètres → Intégrations),
 *   2. the platform SMS connector configured by the superadmin,
 *   3. the env configuration below (Africa's Talking or Twilio over REST, no SDK).
 *
 * Env:
 *   SMS_PROVIDER     africas_talking | twilio
 *   SMS_API_KEY      Africa's Talking API key | Twilio Account SID
 *   SMS_API_SECRET   Africa's Talking username | Twilio Auth Token
 *   SMS_SENDER_ID    Sender ID / short code (AT, optional) | Twilio "From" number (required)
 *   SMS_DEFAULT_COUNTRY_CODE  dialing code used for local numbers (default 237, Cameroon)
 *   SMS_SANDBOX=true use the Africa's Talking sandbox
 */
const logger = require('./logger');

// Lazy: integrationStore → httpConnector do not depend on this module, but keep the load order trivial
const store = () => require('./integrations/integrationStore');
const connector = () => require('./integrations/httpConnector');

function isSMSConfigured() {
  return !!(process.env.SMS_PROVIDER && process.env.SMS_API_KEY && process.env.SMS_API_SECRET);
}

/**
 * Normalize a phone number to E.164 (+237690000000).
 * Local numbers ("690 00 00 00", "0690...") get the default country code.
 */
function normalizePhone(raw, defaultCountryCode = process.env.SMS_DEFAULT_COUNTRY_CODE || '237') {
  if (!raw) return null;
  let digits = String(raw).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else {
    digits = digits.replace(/^0+/, '');
    if (!digits.startsWith(defaultCountryCode)) digits = defaultCountryCode + digits;
  }
  // Cameroon numbers are exactly 9 digits (mobile 6…, fixed 2…): reject anything else before
  // a gateway bills an SMS it cannot deliver
  if (digits.startsWith('237')) return /^237[26]\d{8}$/.test(digits) ? `+${digits}` : null;
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

async function sendViaAfricasTalking(to, message) {
  const base = process.env.SMS_SANDBOX === 'true'
    ? 'https://api.sandbox.africastalking.com'
    : 'https://api.africastalking.com';
  const params = new URLSearchParams({ username: process.env.SMS_API_SECRET, to, message });
  if (process.env.SMS_SENDER_ID) params.append('from', process.env.SMS_SENDER_ID);

  const res = await fetch(`${base}/version1/messaging`, {
    method: 'POST',
    headers: {
      apiKey: process.env.SMS_API_KEY,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params
  });
  const body = await res.json().catch(() => ({}));
  const recipient = body?.SMSMessageData?.Recipients?.[0];
  // statusCode 100/101/102 = processed / sent / queued
  if (res.ok && recipient && [100, 101, 102].includes(recipient.statusCode)) {
    return { sent: true, provider: 'africas_talking', messageId: recipient.messageId, cost: recipient.cost };
  }
  return {
    sent: false,
    provider: 'africas_talking',
    reason: recipient?.status || body?.SMSMessageData?.Message || `HTTP ${res.status}`
  };
}

async function sendViaTwilio(to, message) {
  const sid = process.env.SMS_API_KEY;
  const auth = Buffer.from(`${sid}:${process.env.SMS_API_SECRET}`).toString('base64');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.SMS_SENDER_ID || '', Body: message })
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok && body.sid) return { sent: true, provider: 'twilio', messageId: body.sid };
  return { sent: false, provider: 'twilio', reason: body.message || `HTTP ${res.status}` };
}

/** True when some SMS gateway (connector or env) can be used for this tenant. */
async function isSMSAvailable(tenantId) {
  return isSMSConfigured() || store().hasActiveIntegration('sms', tenantId);
}

const DEFAULT_LOW_CREDIT = 100;

/**
 * Keep the credit the gateway reported with this send (MboaSMS: remainingCredit; HTTP 402 = no credit left)
 * and e-mail an alert the first time it drops below the connector threshold.
 */
async function trackCredit(integration, result) {
  const raw = result.httpStatus === 402 ? 0 : result.outputs.remaining_credit;
  if (raw === undefined || raw === null || raw === '' || !Number.isFinite(Number(raw))) return;
  const balance = Number(raw);
  const configured = Number(integration.settings.low_credit_threshold);
  const threshold = integration.settings.low_credit_threshold !== undefined && integration.settings.low_credit_threshold !== '' && Number.isFinite(configured)
    ? configured : DEFAULT_LOW_CREDIT;
  try {
    if (!await store().recordBalance(integration.id, balance, threshold)) return;
    const { sendAlert } = require('./alertService');
    const empty = balance <= 0;
    await sendAlert({
      tenantId: integration.tenantId,
      subject: empty
        ? `RecallVET - Crédit SMS épuisé (${integration.name})`
        : `RecallVET - Crédit SMS bas : ${balance} restant(s) (${integration.name})`,
      lines: [
        empty
          ? `La passerelle SMS « ${integration.name} » n'a plus de crédit : les rappels SMS ne partent plus.`
          : `La passerelle SMS « ${integration.name} » n'a plus que ${balance} crédit(s) (seuil d'alerte : ${threshold}).`,
        'Rechargez le compte chez le fournisseur SMS pour que les rappels continuent de partir. Cette alerte ne sera renvoyée qu\'après une recharge.',
        `The SMS gateway "${integration.name}" is ${empty ? 'out of credit' : `low on credit (${balance} left)`}: top up the provider account to keep reminders going.`
      ]
    });
  } catch (err) {
    logger.error(`[SMS/${integration.provider}#${integration.id}] credit tracking failed: ${err.message}`);
  }
}

async function sendViaIntegration(integration, phone, message) {
  const cc = process.env.SMS_DEFAULT_COUNTRY_CODE || '237';
  const digits = phone.slice(1);
  try {
    const result = await connector().runOperation(integration, 'send', {
      to: digits,
      to_e164: phone,
      to_local: digits.startsWith(cc) ? digits.slice(cc.length) : digits,
      message,
      sender_id: integration.settings.sender_id || ''
    });
    await trackCredit(integration, result);
    if (result.ok) return { sent: true, provider: integration.provider, messageId: result.outputs.message_id || null, to: phone };
    logger.warn(`[SMS/${integration.provider}#${integration.id}] not sent to ${phone}: ${result.outputs.error}`);
    return { sent: false, provider: integration.provider, reason: result.outputs.error, to: phone };
  } catch (err) {
    logger.error(`[SMS/${integration.provider}#${integration.id}] request failed: ${err.message}`);
    return { sent: false, provider: integration.provider, reason: err.message, to: phone };
  }
}

/**
 * Send one SMS. Never throws: returns { sent, provider, messageId?, reason? }.
 * `integration` forces a given connector (used by the admin "test" button).
 */
async function sendSMS({ to, message, tenantId = null, integration = null }) {
  const phone = normalizePhone(to);
  if (!phone) return { sent: false, reason: `Invalid phone number: ${to}` };

  let gateway = integration;
  if (!gateway) {
    try {
      gateway = await store().resolveIntegration('sms', tenantId);
    } catch (err) {
      logger.error(`[SMS] connector lookup failed, falling back to env config: ${err.message}`);
    }
  }
  if (gateway) return sendViaIntegration(gateway, phone, message);

  if (!isSMSConfigured()) {
    logger.warn('SMS not configured — add an SMS connector in the admin or set SMS_PROVIDER, SMS_API_KEY and SMS_API_SECRET');
    return { sent: false, reason: 'SMS provider not configured' };
  }

  const provider = process.env.SMS_PROVIDER.toLowerCase();
  try {
    let result;
    if (provider === 'africas_talking') result = await sendViaAfricasTalking(phone, message);
    else if (provider === 'twilio') result = await sendViaTwilio(phone, message);
    else return { sent: false, reason: `Unknown SMS provider: ${provider}` };

    if (!result.sent) logger.warn(`[SMS/${provider}] not sent to ${phone}: ${result.reason}`);
    return { ...result, to: phone };
  } catch (err) {
    logger.error(`[SMS/${provider}] request failed: ${err.message}`);
    return { sent: false, provider, reason: err.message };
  }
}

module.exports = { sendSMS, isSMSConfigured, isSMSAvailable, normalizePhone };
