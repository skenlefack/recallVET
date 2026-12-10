const express = require('express');
const router = express.Router();
const db = require('../../../config/db');
const { logAudit } = require('../../../services/auditService');
const validate = require('../../../middleware/validate');
const asyncHandler = require('../../../utils/asyncHandler');
const { can, PERMISSIONS } = require('../../../middleware/permissions');
const { createInvoice, updateInvoice, recordPayment } = require('../../../validators/clinic');
const { computeInvoiceLines, roundMoney } = require('../../../utils/money');

const toMysqlDatetime = (v) => v ? new Date(v).toISOString().slice(0, 19).replace('T', ' ') : null;

// GET /api/v1/clinic/invoices
router.get('/', asyncHandler(async (req, res) => {
  const { status, party_id, date_from, date_to, page = 1, limit: rawLimit = 25 } = req.query;
  const limit = Math.min(parseInt(rawLimit) || 25, 100);
  const offset = (page - 1) * limit;
  let where = 'WHERE i.tenant_id = ?';
  const params = [req.tenant.id];
  if (status) { where += ' AND i.status = ?'; params.push(status); }
  if (party_id) { where += ' AND i.party_id = ?'; params.push(party_id); }
  if (date_from) { where += ' AND i.invoice_date >= ?'; params.push(date_from); }
  if (date_to) { where += ' AND i.invoice_date <= ?'; params.push(date_to); }

  const [[{ total }]] = await db.query(`SELECT COUNT(*) as total FROM rv_invoice i ${where}`, params);
  const [rows] = await db.query(
    `SELECT i.*, p.display_name as party_name
     FROM rv_invoice i LEFT JOIN rv_party p ON i.party_id = p.id
     ${where} ORDER BY i.invoice_date DESC LIMIT ? OFFSET ?`,
    [...params, limit, parseInt(offset)]
  );
  res.json({ success: true, data: rows, pagination: { total, page: parseInt(page), limit, totalPages: Math.ceil(total / limit) } });
}));

// GET /api/v1/clinic/invoices/:id
router.get('/:id', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT i.*, p.display_name as party_name, p.phone_primary, p.email
     FROM rv_invoice i LEFT JOIN rv_party p ON i.party_id = p.id
     WHERE i.id = ? AND i.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  const [lines] = await db.query('SELECT * FROM rv_invoice_line WHERE invoice_id = ?', [req.params.id]);
  const [payments] = await db.query('SELECT * FROM rv_payment WHERE invoice_id = ? ORDER BY payment_date', [req.params.id]);
  res.json({ success: true, data: { ...rows[0], lines, payments } });
}));

// POST /api/v1/clinic/invoices
router.post('/', can('billing'), createInvoice, validate, asyncHandler(async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const b = req.body;

    // Lock the clinic row so two invoices created at the same time cannot get the same number
    await conn.query('SELECT id FROM rv_tenant WHERE id = ? FOR UPDATE', [req.tenant.id]);
    const [[{ last }]] = await conn.query(
      `SELECT COALESCE(MAX(CAST(SUBSTRING(invoice_number, 5) AS UNSIGNED)), 0) as last
       FROM rv_invoice WHERE tenant_id = ? AND invoice_number LIKE 'INV-%'`, [req.tenant.id]);
    const invoice_number = `INV-${String(Number(last) + 1).padStart(5, '0')}`;

    const currency = b.currency || req.tenant.currency;
    const { lines, subtotal, tax_amount, decimals } = computeInvoiceLines(b.lines, currency);
    const discount_amount = roundMoney(parseFloat(b.discount_amount) || 0, decimals);
    const total_amount = roundMoney(subtotal - discount_amount + tax_amount, decimals);

    const [result] = await conn.query(
      `INSERT INTO rv_invoice (tenant_id, site_id, party_id, animal_id, encounter_id, invoice_number, invoice_date, due_date, subtotal, discount_amount, tax_amount, total_amount, currency, status, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
      [req.tenant.id, b.site_id || null, b.party_id, b.animal_id || null, b.encounter_id || null,
        invoice_number, b.invoice_date || new Date().toISOString().split('T')[0], b.due_date || null,
        subtotal, discount_amount, tax_amount, total_amount, currency,
        b.notes || null, req.user.id]
    );
    const invId = result.insertId;

    for (const l of lines) {
      await conn.query(
        `INSERT INTO rv_invoice_line (invoice_id, description, quantity, unit_price, discount_percent, tax_rate, line_total, reference_type, reference_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [invId, l.description, l.qty, l.price, l.disc, l.tax, l.line_total, l.reference_type || 'service', l.reference_id || null]
      );
    }

    await conn.commit();
    await logAudit(req.tenant.id, req.user.id, 'invoice', invId, 'create', null, b, req.ip);
    res.status(201).json({ success: true, data: { id: invId, invoice_number } });
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}));

// PUT /api/v1/clinic/invoices/:id — header fields; lines and totals can only change while the invoice is a draft
router.put('/:id', can('billing'), updateInvoice, validate, asyncHandler(async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const b = req.body;
    const [inv] = await conn.query('SELECT * FROM rv_invoice WHERE id = ? AND tenant_id = ? FOR UPDATE', [req.params.id, req.tenant.id]);
    if (!inv.length) { await conn.rollback(); return res.status(404).json({ success: false, message: 'Not found' }); }
    const isDraft = inv[0].status === 'draft';
    if (['cancelled', 'refunded'].includes(b.status) && !PERMISSIONS.cancelInvoice.includes(req.rvRole) && req.user.role !== 'superadmin') {
      await conn.rollback();
      return res.status(403).json({ success: false, message: 'Only the owner or an administrator can cancel or refund an invoice.' });
    }

    const fields = ['status', 'due_date', 'discount_amount', 'notes'];
    if (isDraft) fields.push('invoice_date');
    const updates = []; const values = [];
    for (const f of fields) { if (b[f] !== undefined) { updates.push(`${f} = ?`); values.push(b[f] === '' ? null : b[f]); } }

    if (Array.isArray(b.lines)) {
      if (!isDraft) {
        await conn.rollback();
        return res.status(409).json({ success: false, message: 'Only draft invoices can have their lines modified.' });
      }
      await conn.query('DELETE FROM rv_invoice_line WHERE invoice_id = ?', [req.params.id]);
      const { lines, subtotal, tax_amount, decimals } = computeInvoiceLines(b.lines, inv[0].currency);
      for (const l of lines) {
        await conn.query(
          `INSERT INTO rv_invoice_line (invoice_id, description, quantity, unit_price, discount_percent, tax_rate, line_total, reference_type, reference_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [req.params.id, l.description, l.qty, l.price, l.disc, l.tax, l.line_total, l.reference_type || 'service', l.reference_id || null]);
      }
      const discount_amount = b.discount_amount !== undefined ? (parseFloat(b.discount_amount) || 0) : (parseFloat(inv[0].discount_amount) || 0);
      updates.push('subtotal = ?', 'tax_amount = ?', 'total_amount = ?');
      values.push(subtotal, tax_amount, roundMoney(subtotal - discount_amount + tax_amount, decimals));
    }

    if (updates.length) {
      values.push(req.params.id, req.tenant.id);
      await conn.query(`UPDATE rv_invoice SET ${updates.join(', ')} WHERE id = ? AND tenant_id = ?`, values);
    }
    await conn.commit();
    await logAudit(req.tenant.id, req.user.id, 'invoice', req.params.id, 'update', inv[0], b, req.ip);
    res.json({ success: true, message: 'Updated' });
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}));

// POST /api/v1/clinic/invoices/:id/pay — record a payment
router.post('/:id/pay', can('billing'), recordPayment, validate, asyncHandler(async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const b = req.body;
    const [inv] = await conn.query('SELECT * FROM rv_invoice WHERE id = ? AND tenant_id = ? FOR UPDATE', [req.params.id, req.tenant.id]);
    if (!inv.length) { await conn.rollback(); return res.status(404).json({ success: false, message: 'Not found' }); }
    if (['paid', 'cancelled', 'refunded'].includes(inv[0].status)) {
      await conn.rollback();
      return res.status(409).json({ success: false, message: `Cannot record a payment on a ${inv[0].status} invoice.` });
    }

    await conn.query(
      `INSERT INTO rv_payment (tenant_id, invoice_id, amount, payment_method, payment_reference, payment_date, received_by, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.tenant.id, req.params.id, b.amount, b.payment_method || 'cash', b.payment_reference || null,
        toMysqlDatetime(b.payment_date || new Date().toISOString()), req.user.id, b.notes || null]
    );

    // Check total paid
    const [[{ total_paid }]] = await conn.query('SELECT COALESCE(SUM(amount),0) as total_paid FROM rv_payment WHERE invoice_id = ?', [req.params.id]);
    // DECIMAL values come back from mysql2 as strings: compare them as numbers
    const newStatus = Number(total_paid) >= Number(inv[0].total_amount) ? 'paid' : 'partially_paid';
    await conn.query('UPDATE rv_invoice SET status = ? WHERE id = ?', [newStatus, req.params.id]);

    await conn.commit();
    res.json({ success: true, message: 'Payment recorded', data: { status: newStatus, total_paid } });
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}));

module.exports = router;
