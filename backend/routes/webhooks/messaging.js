/**
 * Inbound client replies to reminders ("OUI" / "NON").
 *
 *   POST /api/webhooks/messaging/sms?token=SMS_WEBHOOK_SECRET   Africa's Talking (from, text) or Twilio (From, Body)
 *   ALL  /api/webhooks/messaging/sms/:token                      same, for a gateway configured in the admin
 *                                                                (token = rv_integration.webhook_token)
 *   GET  /api/webhooks/messaging/whatsapp                        Meta verification (verify token of the WhatsApp
 *                                                                connector, or WHATSAPP_VERIFY_TOKEN)
 *   POST /api/webhooks/messaging/whatsapp                        Meta events, signed with the app secret:
 *                                                                client replies and delivery statuses
 *
 * Mounted before the global JSON parser: the WhatsApp signature is computed on the raw body.
 */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const logger = require('../../services/logger');
const db = require('../../config/db');
const { handleReply, handleWhatsAppStatus } = require('../../services/reminderService');
const { renderFirst } = require('../../services/integrations/template');
const { hydrate } = require('../../services/integrations/integrationStore');
const { refreshConfig } = require('../../services/whatsappService');

const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

// ── SMS ──
async function processInboundSms(req, res, from, text) {
  try {
    const result = await handleReply(from, text);
    logger.info(`Inbound SMS from ${from}: ${result.matched ? result.action : 'no matching reminder'}`);
  } catch (err) {
    logger.error(`Inbound SMS handling failed: ${err.message}`);
  }
  // Twilio expects TwiML; Africa's Talking and most gateways only need a 200
  if (req.body?.From) return res.type('text/xml').send('<Response></Response>');
  res.sendStatus(200);
}

router.post('/sms', express.urlencoded({ extended: false }), async (req, res) => {
  if (!process.env.SMS_WEBHOOK_SECRET || !safeEqual(req.query.token, process.env.SMS_WEBHOOK_SECRET)) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  return processInboundSms(req, res, req.body.from || req.body.From, req.body.text ?? req.body.Body);
});

// Gateway configured in the admin: field names come from connector.inbound (defaults: AT / Twilio names)
router.all('/sms/:token', express.urlencoded({ extended: false }), express.json(), async (req, res) => {
  if (!/^[a-f0-9]{48}$/.test(req.params.token)) return res.sendStatus(404);
  const [rows] = await db.query(
    "SELECT * FROM rv_integration WHERE webhook_token = ? AND category = 'sms' AND is_active = 1",
    [req.params.token]
  ).catch(() => [[]]);
  if (!rows.length) return res.sendStatus(404);

  const inbound = hydrate(rows[0]).connector.inbound || {};
  const ctx = { body: req.body || {}, query: req.query || {} };
  const from = renderFirst(inbound.from || ['{{body.from}}', '{{body.From}}', '{{body.sender}}', '{{query.from}}', '{{query.sender}}'], ctx);
  const text = renderFirst(inbound.text || ['{{body.text}}', '{{body.Body}}', '{{body.message}}', '{{query.text}}', '{{query.message}}'], ctx);
  if (!from || text === undefined) return res.sendStatus(200);
  return processInboundSms(req, res, String(from), String(text));
});

// ── WhatsApp (Meta Cloud API) ──
router.get('/whatsapp', async (req, res) => {
  const { verifyToken } = await refreshConfig();
  if (req.query['hub.mode'] === 'subscribe' && verifyToken &&
      safeEqual(req.query['hub.verify_token'], verifyToken)) {
    return res.status(200).send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

router.post('/whatsapp', express.raw({ type: 'application/json' }), async (req, res) => {
  const { appSecret: secret } = await refreshConfig();
  const signature = req.headers['x-hub-signature-256'];
  const expected = secret ? 'sha256=' + crypto.createHmac('sha256', secret).update(req.body).digest('hex') : null;
  if (!expected || !safeEqual(signature, expected)) return res.sendStatus(403);

  // Acknowledge fast: Meta retries when the answer takes too long
  res.sendStatus(200);
  try {
    const payload = JSON.parse(req.body.toString('utf8'));
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        for (const msg of change.value?.messages || []) {
          const text = msg.text?.body || msg.button?.text || msg.interactive?.button_reply?.title;
          if (msg.from && text) await handleReply(`+${msg.from}`, text);
        }
        for (const status of change.value?.statuses || []) {
          const outcome = await handleWhatsAppStatus(status);
          if (outcome.startsWith('fallback')) logger.info(`WhatsApp ${status.id} failed (${status.errors?.[0]?.code}): ${outcome}`);
        }
      }
    }
  } catch (err) {
    logger.error(`Inbound WhatsApp handling failed: ${err.message}`);
  }
});

module.exports = router;
