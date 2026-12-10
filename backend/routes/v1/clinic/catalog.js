const express = require('express');
const router = express.Router();
const db = require('../../../config/db');
const { logAudit } = require('../../../services/auditService');
const asyncHandler = require('../../../utils/asyncHandler');
const validate = require('../../../middleware/validate');
const { can } = require('../../../middleware/permissions');
const { idParam, createService, updateService } = require('../../../validators/clinic');

const duplicateCode = (res) => res.status(409).json({ success: false, message: 'A service with this code already exists.' });

// GET /api/v1/clinic/catalog — the clinic's services
router.get('/', asyncHandler(async (req, res) => {
  const { search, category, active, page = 1, limit: rawLimit = 25 } = req.query;
  const limit = Math.min(parseInt(rawLimit) || 25, 100);
  const offset = (page - 1) * limit;
  let where = 'WHERE tenant_id = ?';
  const params = [req.tenant.id];
  if (search) { where += ' AND (name LIKE ? OR code LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
  if (category) { where += ' AND category = ?'; params.push(category); }
  if (active !== undefined && active !== '') { where += ' AND is_active = ?'; params.push(active === 'true' ? 1 : 0); }

  const [[{ total }]] = await db.query(`SELECT COUNT(*) as total FROM rv_service_catalog ${where}`, params);
  const [rows] = await db.query(
    `SELECT * FROM rv_service_catalog ${where} ORDER BY is_active DESC, name LIMIT ? OFFSET ?`,
    [...params, limit, parseInt(offset)]
  );
  res.json({ success: true, data: rows, pagination: { total, page: parseInt(page), limit, totalPages: Math.ceil(total / limit) } });
}));

// GET /api/v1/clinic/catalog/items?search= — what an invoice line can be picked from:
// active services and active pharmacy products, with their price and VAT rate
router.get('/items', asyncHandler(async (req, res) => {
  const search = `%${(req.query.search || '').trim()}%`;
  const limit = Math.min(parseInt(req.query.limit) || 20, 50);
  const [services] = await db.query(
    `SELECT 'service' as item_type, id, code, name, category, unit_price, tax_rate, NULL as total_stock
     FROM rv_service_catalog
     WHERE tenant_id = ? AND is_active = 1 AND (name LIKE ? OR code LIKE ?)
     ORDER BY name LIMIT ?`, [req.tenant.id, search, search, limit]);
  const [products] = await db.query(
    `SELECT 'product' as item_type, p.id, p.sku as code, p.name, 'product' as category, p.unit_price, p.vat_rate as tax_rate,
            COALESCE((SELECT SUM(sl.quantity_on_hand) FROM rv_stock_lot sl WHERE sl.product_id = p.id AND sl.status = 'available'), 0) as total_stock
     FROM rv_product p
     WHERE p.tenant_id = ? AND p.is_active = 1 AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)
     ORDER BY p.name LIMIT ?`, [req.tenant.id, search, search, search, limit]);
  res.json({ success: true, data: [...services, ...products] });
}));

// POST /api/v1/clinic/catalog
router.post('/', can('manageCatalog'), createService, validate, asyncHandler(async (req, res) => {
  const b = req.body;
  try {
    const [result] = await db.query(
      `INSERT INTO rv_service_catalog (tenant_id, code, name, category, unit_price, tax_rate, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [req.tenant.id, b.code || null, b.name, b.category || 'other', b.unit_price || 0, b.tax_rate || 0, b.is_active === false ? 0 : 1]
    );
    await logAudit(req.tenant.id, req.user.id, 'service_catalog', result.insertId, 'create', null, b, req.ip);
    res.status(201).json({ success: true, data: { id: result.insertId } });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return duplicateCode(res);
    throw error;
  }
}));

// PUT /api/v1/clinic/catalog/:id
router.put('/:id', can('manageCatalog'), updateService, validate, asyncHandler(async (req, res) => {
  const fields = ['code', 'name', 'category', 'unit_price', 'tax_rate', 'is_active'];
  const updates = []; const values = [];
  for (const f of fields) {
    if (req.body[f] === undefined) continue;
    updates.push(`${f} = ?`);
    values.push(f === 'is_active' ? (req.body[f] ? 1 : 0) : (req.body[f] === '' ? null : req.body[f]));
  }
  if (!updates.length) return res.status(400).json({ success: false, message: 'No fields' });
  values.push(req.params.id, req.tenant.id);
  try {
    const [result] = await db.query(`UPDATE rv_service_catalog SET ${updates.join(', ')} WHERE id = ? AND tenant_id = ?`, values);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Not found' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return duplicateCode(res);
    throw error;
  }
  await logAudit(req.tenant.id, req.user.id, 'service_catalog', req.params.id, 'update', null, req.body, req.ip);
  res.json({ success: true, message: 'Updated' });
}));

// DELETE /api/v1/clinic/catalog/:id — deactivates: invoices already issued keep their lines
router.delete('/:id', can('manageCatalog'), idParam, validate, asyncHandler(async (req, res) => {
  const [result] = await db.query('UPDATE rv_service_catalog SET is_active = 0 WHERE id = ? AND tenant_id = ?', [req.params.id, req.tenant.id]);
  if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Not found' });
  await logAudit(req.tenant.id, req.user.id, 'service_catalog', req.params.id, 'deactivate', null, null, req.ip);
  res.json({ success: true, message: 'Deactivated' });
}));

module.exports = router;
