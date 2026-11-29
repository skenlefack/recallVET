/**
 * Payment aggregator notifications: ALL /api/webhooks/payments/:token
 *
 * The token (rv_integration.webhook_token) identifies the connector. Mounted with a raw body parser:
 * HMAC signatures are computed over the exact bytes received.
 */
const express = require('express');
const router = express.Router();
const logger = require('../../services/logger');
const { handleWebhook } = require('../../services/paymentService');

function parseBody(req) {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!raw) return { raw, body: {} };
  const type = String(req.headers['content-type'] || '');
  if (type.includes('application/x-www-form-urlencoded')) return { raw, body: Object.fromEntries(new URLSearchParams(raw)) };
  try {
    return { raw, body: JSON.parse(raw) };
  } catch {
    return { raw, body: type.includes('json') ? {} : Object.fromEntries(new URLSearchParams(raw)) };
  }
}

router.all('/:token', async (req, res) => {
  if (!/^[a-f0-9]{48}$/.test(req.params.token)) return res.sendStatus(404);
  const { raw, body } = parseBody(req);
  try {
    const result = await handleWebhook(req.params.token, { rawBody: raw, body, query: req.query, headers: req.headers });
    res.status(result.status).send(result.body);
  } catch (err) {
    // 500 → the aggregator retries later; the reconcile job also catches up on pending transactions
    logger.error(`[payments] webhook processing failed: ${err.stack || err.message}`);
    res.status(500).send('Error');
  }
});

module.exports = router;
