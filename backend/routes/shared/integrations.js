/**
 * CRUD + test for configurable connectors, shared by:
 *   /api/v1/integrations      tenant connectors (payment aggregators, SMS gateway) — owner/admin
 *   /api/admin/integrations   platform connectors (default SMS gateway, subscription payments, WhatsApp) — superadmin
 */
const express = require('express');
const { body, param, query } = require('express-validator');
const db = require('../../config/db');
const validate = require('../../middleware/validate');
const asyncHandler = require('../../utils/asyncHandler');
const { logAudit } = require('../../services/auditService');
const logger = require('../../services/logger');
const { getPreset, listPresets } = require('../../services/integrations/presets');
const store = require('../../services/integrations/integrationStore');
const { sendSMS } = require('../../services/smsService');
const { checkConnection } = require('../../services/whatsappService');
const { initiatePayment, PaymentError } = require('../../services/paymentService');

const SCOPES = {
  tenant: { categories: ['payment', 'sms'] },
  platform: { categories: ['sms', 'payment', 'whatsapp'] }
};

function createIntegrationRouter(scope) {
  const router = express.Router();
  const { categories } = SCOPES[scope];
  const tenantOf = (req) => (scope === 'tenant' ? req.tenant.id : null);
  const scopeWhere = (req) => (scope === 'tenant'
    ? { sql: 'tenant_id = ?', params: [req.tenant.id] }
    : { sql: 'tenant_id IS NULL', params: [] });

  async function findRow(req, id) {
    const w = scopeWhere(req);
    const [rows] = await db.query(`SELECT * FROM rv_integration WHERE id = ? AND ${w.sql}`, [id, ...w.params]);
    return rows[0] || null;
  }

  // Only one default per scope + category
  async function applyDefault(req, row) {
    const w = scopeWhere(req);
    const [[{ n }]] = await db.query(
      `SELECT COUNT(*) AS n FROM rv_integration WHERE ${w.sql} AND category = ? AND is_default = 1 AND id <> ?`,
      [...w.params, row.category, row.id]
    );
    if (row.is_default) {
      await db.query(`UPDATE rv_integration SET is_default = 0 WHERE ${w.sql} AND category = ? AND id <> ?`, [...w.params, row.category, row.id]);
    } else if (!Number(n)) {
      await db.query('UPDATE rv_integration SET is_default = 1 WHERE id = ?', [row.id]);
    }
  }

  // Never log secret values: only which keys changed
  // (rv_audit_log is tenant-scoped: platform connector changes go to the application log)
  const audit = (req, action, id, details) => (scope === 'tenant'
    ? logAudit(req.tenant.id, req.user.id, 'integration', id, action, null, details, req.ip)
    : logger.info(`[integrations] platform connector #${id} ${action} by user #${req.user.id}`, details));

  const bodyRules = [
    body('name').optional().trim().isLength({ min: 1, max: 150 }),
    body('environment').optional().isIn(['sandbox', 'live']),
    body('is_active').optional().isBoolean(),
    body('is_default').optional().isBoolean(),
    body('settings').optional({ values: 'null' }).isObject(),
    body('secrets').optional({ values: 'null' }).isObject(),
    body('connector').optional({ values: 'null' }).isObject()
  ];

  // GET /presets?category=payment — catalogue of supported providers + their form fields
  router.get('/presets', [query('category').optional().isIn(categories), validate], (req, res) => {
    const presets = (req.query.category ? listPresets(req.query.category) : listPresets())
      .filter(p => categories.includes(p.category));
    res.json({ success: true, data: presets });
  });

  // GET / — connectors of this scope
  router.get('/', [query('category').optional().isIn(categories), validate], asyncHandler(async (req, res) => {
    const w = scopeWhere(req);
    const params = [...w.params];
    let sql = `SELECT * FROM rv_integration WHERE ${w.sql}`;
    if (req.query.category) { sql += ' AND category = ?'; params.push(req.query.category); }
    const [rows] = await db.query(`${sql} ORDER BY category, is_default DESC, name`, params);
    const data = rows.map(store.toPublic);

    // Tenants also see whether a platform SMS gateway exists (used when they have none of their own)
    let platformSms = null;
    if (scope === 'tenant') {
      const [[p]] = await db.query("SELECT COUNT(*) AS n FROM rv_integration WHERE tenant_id IS NULL AND category = 'sms' AND is_active = 1");
      platformSms = Number(p?.n) > 0;
    }
    res.json({ success: true, data, meta: { platform_sms_available: platformSms } });
  }));

  // GET /:id
  router.get('/:id', [param('id').isInt({ min: 1 }), validate], asyncHandler(async (req, res) => {
    const row = await findRow(req, req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, data: store.toPublic(row) });
  }));

  // POST / — create a connector from a preset (or the custom HTTP preset)
  router.post('/', [
    body('category').isIn(categories),
    body('provider').isString().trim().notEmpty(),
    ...bodyRules,
    validate
  ], asyncHandler(async (req, res) => {
    const b = req.body;
    const preset = getPreset(b.provider);
    if (!preset || preset.category !== b.category) {
      return res.status(400).json({ success: false, message: 'Fournisseur inconnu pour cette catégorie' });
    }
    const settings = b.settings || {};
    const secrets = store.mergeSecrets({}, b.secrets);
    const connector = preset.native ? null : (b.connector || (preset.custom ? preset.connector : null));
    const errors = [
      ...store.validateFields(preset, settings, secrets),
      ...(connector ? store.validateConnector(connector, b.category) : [])
    ];
    if (errors.length) return res.status(400).json({ success: false, message: errors[0], errors });

    const [ins] = await db.query(
      `INSERT INTO rv_integration (tenant_id, category, provider, name, environment, is_active, is_default, settings, secrets, connector, webhook_token, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [tenantOf(req), b.category, preset.key, b.name || preset.label, b.environment || settings.environment || 'sandbox',
        b.is_active === false ? 0 : 1, b.is_default ? 1 : 0, JSON.stringify(settings), store.encryptSecrets(secrets),
        connector ? JSON.stringify(connector) : null, store.newWebhookToken(), req.user.id]
    );
    const row = await findRow(req, ins.insertId);
    await applyDefault(req, { ...row, is_default: !!b.is_default });
    store.invalidateCache();
    audit(req, 'create', ins.insertId, { provider: preset.key, category: b.category });
    res.status(201).json({ success: true, data: store.toPublic(await findRow(req, ins.insertId)) });
  }));

  // PUT /:id — secrets: '' keeps the stored value, null removes it; connector: null = back to the preset
  router.put('/:id', [param('id').isInt({ min: 1 }), ...bodyRules, validate], asyncHandler(async (req, res) => {
    const row = await findRow(req, req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Not found' });
    const preset = getPreset(row.provider);
    const b = req.body;

    let existingSecrets = {};
    try { existingSecrets = store.decryptSecrets(row.secrets); } catch { existingSecrets = {}; }
    // mysql2 returns JSON columns already parsed (the unit-test mocks return strings)
    const storedSettings = typeof row.settings === 'string' ? JSON.parse(row.settings || '{}') : (row.settings || {});
    const settings = b.settings !== undefined ? (b.settings || {}) : storedSettings;
    const secrets = store.mergeSecrets(existingSecrets, b.secrets);
    let connector = row.connector ? (typeof row.connector === 'string' ? JSON.parse(row.connector) : row.connector) : null;
    if (b.connector !== undefined && !preset?.native) connector = b.connector;
    if (!connector && preset?.custom) connector = preset.connector;

    const errors = [
      ...(preset ? store.validateFields(preset, settings, secrets) : ['Fournisseur inconnu']),
      ...(connector ? store.validateConnector(connector, row.category) : [])
    ];
    if (errors.length) return res.status(400).json({ success: false, message: errors[0], errors });

    await db.query(
      `UPDATE rv_integration SET name = ?, environment = ?, is_active = ?, is_default = ?, settings = ?, secrets = ?, connector = ?
       WHERE id = ?`,
      [b.name || row.name, b.environment || settings.environment || row.environment,
        b.is_active === undefined ? row.is_active : (b.is_active ? 1 : 0),
        b.is_default === undefined ? row.is_default : (b.is_default ? 1 : 0),
        JSON.stringify(settings), store.encryptSecrets(secrets), connector ? JSON.stringify(connector) : null, row.id]
    );
    const updated = await findRow(req, row.id);
    if (b.is_default !== undefined) await applyDefault(req, { ...updated, is_default: !!b.is_default });
    store.invalidateCache();
    store.clearTokenCache(row.id);
    audit(req, 'update', row.id, { fields: Object.keys(b).filter(k => k !== 'secrets'), secrets_changed: Object.keys(b.secrets || {}) });
    res.json({ success: true, data: store.toPublic(await findRow(req, row.id)) });
  }));

  // POST /:id/rotate-webhook — new webhook URL (the old one stops working)
  router.post('/:id/rotate-webhook', [param('id').isInt({ min: 1 }), validate], asyncHandler(async (req, res) => {
    const row = await findRow(req, req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Not found' });
    await db.query('UPDATE rv_integration SET webhook_token = ? WHERE id = ?', [store.newWebhookToken(), row.id]);
    audit(req, 'rotate_webhook', row.id, {});
    res.json({ success: true, data: store.toPublic(await findRow(req, row.id)) });
  }));

  // DELETE /:id — transactions keep their history (integration_id is set to NULL)
  router.delete('/:id', [param('id').isInt({ min: 1 }), validate], asyncHandler(async (req, res) => {
    const row = await findRow(req, req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Not found' });
    const [[{ pending }]] = await db.query(
      "SELECT COUNT(*) AS pending FROM rv_payment_transaction WHERE integration_id = ? AND status = 'pending'", [row.id]
    );
    if (Number(pending) > 0) {
      return res.status(409).json({ success: false, message: `${pending} paiement(s) en attente utilisent ce connecteur : désactivez-le plutôt, puis supprimez-le une fois traités.` });
    }
    await db.query('DELETE FROM rv_integration WHERE id = ?', [row.id]);
    if (row.is_default) {
      const w = scopeWhere(req);
      await db.query(
        `UPDATE rv_integration SET is_default = 1 WHERE ${w.sql} AND category = ? ORDER BY is_active DESC, id ASC LIMIT 1`,
        [...w.params, row.category]
      );
    }
    store.invalidateCache();
    store.clearTokenCache(row.id);
    audit(req, 'delete', row.id, { provider: row.provider });
    res.json({ success: true, message: 'Connecteur supprimé' });
  }));

  // POST /:id/test — SMS: send a real message; payment (tenant only): request a real payment flagged as test;
  // WhatsApp: check the account with Meta, nothing is sent
  router.post('/:id/test', [
    param('id').isInt({ min: 1 }),
    body('phone').optional().isString().trim(),
    body('amount').optional().isFloat({ min: 1 }),
    body('message').optional().isString().isLength({ max: 480 }),
    validate
  ], asyncHandler(async (req, res) => {
    const row = await findRow(req, req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Not found' });

    let success = false;
    let message;
    let data = null;
    if (row.category !== 'whatsapp' && !req.body.phone) {
      return res.status(400).json({ success: false, message: 'Numéro de téléphone obligatoire' });
    }
    if (row.category === 'whatsapp') {
      const result = await checkConnection(store.hydrate(row));
      success = result.ok;
      message = result.message;
    } else if (row.category === 'sms') {
      const result = await sendSMS({
        to: req.body.phone,
        message: req.body.message || 'RecallVET : message de test de votre passerelle SMS.',
        integration: store.hydrate(row)
      });
      success = !!result.sent;
      message = success ? `SMS envoyé à ${result.to}${result.messageId ? ` (id ${result.messageId})` : ''}` : `Échec : ${result.reason}`;
      data = result;
    } else if (scope === 'platform') {
      // A payment needs a clinic: the platform connector is tested by paying a subscription
      message = 'Testez ce connecteur en payant un abonnement depuis Paramètres → Facturation d\'une clinique de test.';
    } else {
      try {
        data = await initiatePayment({
          tenantId: req.tenant.id, userId: req.user.id, integrationId: row.id,
          amount: req.body.amount || 100, phone: req.body.phone, isTest: true
        });
        success = data.status !== 'failed';
        message = data.payment_url
          ? 'Demande créée : ouvrez la page de paiement pour finaliser le test.'
          : (data.message || 'Demande envoyée : validez le paiement sur le téléphone.');
      } catch (err) {
        if (!(err instanceof PaymentError)) throw err;
        message = err.message;
        data = err.data || null;
      }
    }

    await db.query(
      'UPDATE rv_integration SET last_test_at = NOW(), last_test_status = ?, last_test_message = ? WHERE id = ?',
      [success ? 'success' : 'failed', String(message).slice(0, 500), row.id]
    );
    res.status(success ? 200 : 422).json({ success, message, data });
  }));

  return router;
}

module.exports = { createIntegrationRouter };
