const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const db = require('../../config/db');
const validate = require('../../middleware/validate');
const asyncHandler = require('../../utils/asyncHandler');
const { can } = require('../../middleware/permissions');
const { logAudit } = require('../../services/auditService');
const { getPreset } = require('../../services/integrations/presets');
const {
  initiatePayment, refreshTransaction, cancelTransaction, loadTransaction, toView, PaymentError
} = require('../../services/paymentService');

const sendPaymentError = (res, err) => res.status(err.statusCode).json({ success: false, message: err.message, data: err.data });

// GET /api/v1/payments/providers — active payment connectors (for the "Encaisser" dialog)
router.get('/providers', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT id, name, provider, environment, is_default, connector
     FROM rv_integration WHERE tenant_id = ? AND category = 'payment' AND is_active = 1
     ORDER BY is_default DESC, name`,
    [req.tenant.id]
  );
  res.json({
    success: true,
    data: rows.map(r => {
      const preset = getPreset(r.provider);
      const connector = typeof r.connector === 'string' ? JSON.parse(r.connector) : r.connector;
      return {
        id: r.id, name: r.name, provider: r.provider, provider_label: preset?.label || r.provider,
        environment: r.environment, is_default: !!r.is_default, flow: connector?.flow || preset?.flow || 'push'
      };
    })
  });
}));

// GET /api/v1/payments/transactions
router.get('/transactions', [
  query('status').optional().isIn(['pending', 'success', 'failed', 'cancelled', 'expired']),
  query('invoice_id').optional().isInt({ min: 1 }),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  validate
], asyncHandler(async (req, res) => {
  const { status, invoice_id, page = 1, limit: rawLimit = 25 } = req.query;
  const limit = Math.min(parseInt(rawLimit) || 25, 100);
  const offset = (page - 1) * limit;
  let where = 'WHERE t.tenant_id = ? AND t.saas_invoice_id IS NULL';
  const params = [req.tenant.id];
  if (status) { where += ' AND t.status = ?'; params.push(status); }
  if (invoice_id) { where += ' AND t.invoice_id = ?'; params.push(invoice_id); }

  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM rv_payment_transaction t ${where}`, params);
  const [rows] = await db.query(
    `SELECT t.*, i.name AS integration_name, i.provider, inv.invoice_number,
            CONCAT_WS(' ', u.first_name, u.last_name) AS created_by_name
     FROM rv_payment_transaction t
     LEFT JOIN rv_integration i ON i.id = t.integration_id
     LEFT JOIN rv_invoice inv ON inv.id = t.invoice_id
     LEFT JOIN rv_users u ON u.id = t.created_by
     ${where} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  const [summary] = await db.query(
    `SELECT status, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amount FROM rv_payment_transaction
     WHERE tenant_id = ? AND saas_invoice_id IS NULL AND is_test = 0 AND created_at >= NOW() - INTERVAL 30 DAY GROUP BY status`,
    [req.tenant.id]
  );
  res.json({
    success: true,
    data: rows.map(toView),
    summary: Object.fromEntries(summary.map(s => [s.status, { count: Number(s.count), amount: Number(s.amount) }])),
    pagination: { total, page: parseInt(page), limit, totalPages: Math.ceil(total / limit) }
  });
}));

// GET /api/v1/payments/transactions/:id?refresh=1 — refresh asks the aggregator when still pending
router.get('/transactions/:id', [param('id').isInt({ min: 1 }), validate], asyncHandler(async (req, res) => {
  let tx = await loadTransaction(req.params.id, req.tenant.id);
  if (!tx) return res.status(404).json({ success: false, message: 'Not found' });
  if (req.query.refresh && tx.status === 'pending') {
    // Throttle provider calls when several screens poll the same transaction
    const last = tx.last_checked_at ? new Date(tx.last_checked_at).getTime() : 0;
    if (Date.now() - last > 4000) tx = await refreshTransaction(tx);
  }
  res.json({ success: true, data: toView(tx) });
}));

// POST /api/v1/payments/mobile-money — ask the client to pay an invoice
router.post('/mobile-money', can('sell'), [
  body('invoice_id').isInt({ min: 1 }),
  body('amount').optional({ values: 'falsy' }).isFloat({ min: 1 }),
  body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
  body('integration_id').optional({ values: 'falsy' }).isInt({ min: 1 }),
  validate
], asyncHandler(async (req, res) => {
  try {
    const tx = await initiatePayment({
      tenantId: req.tenant.id,
      userId: req.user.id,
      invoiceId: req.body.invoice_id,
      amount: req.body.amount ? Number(req.body.amount) : null,
      phone: req.body.phone || null,
      integrationId: req.body.integration_id || null
    });
    await logAudit(req.tenant.id, req.user.id, 'payment_transaction', tx.id, 'initiate', null,
      { invoice_id: tx.invoice_id, amount: tx.amount, reference: tx.reference }, req.ip);
    res.status(201).json({ success: true, data: tx });
  } catch (err) {
    if (err instanceof PaymentError) return sendPaymentError(res, err);
    throw err;
  }
}));

// POST /api/v1/payments/transactions/:id/cancel
router.post('/transactions/:id/cancel', can('sell'), [param('id').isInt({ min: 1 }), validate], asyncHandler(async (req, res) => {
  try {
    const tx = await cancelTransaction(req.params.id, req.tenant.id);
    res.json({ success: true, data: toView(tx), message: tx.status === 'cancelled' ? 'Transaction annulée' : 'La transaction était déjà finalisée' });
  } catch (err) {
    if (err instanceof PaymentError) return sendPaymentError(res, err);
    throw err;
  }
}));

module.exports = router;
