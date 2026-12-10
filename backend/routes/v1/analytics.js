const express = require('express');
const router = express.Router();
const db = require('../../config/db');
const asyncHandler = require('../../utils/asyncHandler');

// Invoices that do not count as revenue
const NOT_REVENUE = "('draft','cancelled','refunded')";

/**
 * Structure/site filter for a table with a `site_id` column.
 * Only sites carry a structure, so a structure filter matches the rows of its sites.
 */
function siteFilter(req, params, column = 'site_id') {
  let sql = '';
  if (req.query.structure_id) {
    sql += ` AND ${column} IN (SELECT id FROM rv_site WHERE structure_id = ?)`;
    params.push(req.query.structure_id);
  }
  if (req.query.site_id) {
    sql += ` AND ${column} = ?`;
    params.push(req.query.site_id);
  }
  return sql;
}

// GET /api/v1/analytics/multi-clinic-summary
// Totals cover the whole tenant; per-structure figures only count rows recorded at one of the structure's sites.
router.get('/multi-clinic-summary', asyncHandler(async (req, res) => {
  const tenantId = req.tenant.id;
  const today = new Date().toISOString().split('T')[0];
  const firstDay = `${today.slice(0, 7)}-01`;

  const [structures] = await db.query(
    `SELECT s.id, s.name, s.type,
            (SELECT COUNT(*) FROM rv_site si WHERE si.structure_id = s.id) as site_count
     FROM rv_structure s WHERE s.tenant_id = ? AND s.is_active = 1 ORDER BY s.name`,
    [tenantId]
  );

  // Today's appointments
  const [appointments] = await db.query(
    `SELECT si.structure_id,
            COUNT(*) as total,
            SUM(CASE WHEN a.status IN ('scheduled','confirmed') THEN 1 ELSE 0 END) as scheduled,
            SUM(CASE WHEN a.status = 'completed' THEN 1 ELSE 0 END) as completed
     FROM rv_appointment a
     LEFT JOIN rv_site si ON a.site_id = si.id
     WHERE a.tenant_id = ? AND a.scheduled_date = ?
     GROUP BY si.structure_id`,
    [tenantId, today]
  );

  // Revenue this month
  const [revenue] = await db.query(
    `SELECT si.structure_id, SUM(i.total_amount) as revenue, COUNT(*) as invoice_count
     FROM rv_invoice i
     LEFT JOIN rv_site si ON i.site_id = si.id
     WHERE i.tenant_id = ? AND i.invoice_date >= ? AND i.status NOT IN ${NOT_REVENUE}
     GROUP BY si.structure_id`,
    [tenantId, firstDay]
  );

  // Animals have no site: per structure, count the animals seen there this month
  const [animalsSeen] = await db.query(
    `SELECT si.structure_id, COUNT(DISTINCT e.animal_id) as count
     FROM rv_encounter e
     JOIN rv_site si ON e.site_id = si.id
     WHERE e.tenant_id = ? AND e.encounter_date >= ?
     GROUP BY si.structure_id`,
    [tenantId, firstDay]
  );
  const [[{ activeAnimals }]] = await db.query(
    'SELECT COUNT(*) as activeAnimals FROM rv_animal WHERE tenant_id = ? AND is_alive = 1 AND archived_at IS NULL', [tenantId]);

  // Products below their reorder level, per structure (stock held at the structure's sites) and overall
  const [stockAlerts] = await db.query(
    `SELECT structure_id, COUNT(*) as alert_count FROM (
       SELECT si.structure_id, pr.id
       FROM rv_product pr
       JOIN rv_stock_lot sl ON sl.product_id = pr.id
       JOIN rv_stock_location loc ON sl.location_id = loc.id
       JOIN rv_site si ON loc.site_id = si.id
       WHERE pr.tenant_id = ? AND pr.reorder_level > 0
       GROUP BY si.structure_id, pr.id, pr.reorder_level
       HAVING SUM(sl.quantity_on_hand) < pr.reorder_level
     ) x GROUP BY structure_id`,
    [tenantId]
  );
  const [[{ belowReorder }]] = await db.query(
    `SELECT COUNT(*) as belowReorder FROM (
       SELECT pr.id FROM rv_product pr
       LEFT JOIN rv_stock_lot sl ON sl.product_id = pr.id
       WHERE pr.tenant_id = ? AND pr.reorder_level > 0
       GROUP BY pr.id, pr.reorder_level
       HAVING COALESCE(SUM(sl.quantity_on_hand), 0) < pr.reorder_level
     ) x`,
    [tenantId]
  );

  res.json({
    success: true,
    data: {
      structures,
      appointments,
      revenue,
      animals: animalsSeen,
      stockAlerts,
      currency: req.tenant.currency || 'XAF',
      totals: {
        appointments: appointments.reduce((n, r) => n + Number(r.total), 0),
        revenue: revenue.reduce((n, r) => n + Number(r.revenue || 0), 0),
        activeAnimals: Number(activeAnimals),
        stockAlerts: Number(belowReorder)
      }
    }
  });
}));

// GET /api/v1/analytics/revenue
router.get('/revenue', asyncHandler(async (req, res) => {
  const { period = 'monthly', date_from, date_to } = req.query;
  let groupExpr, selectExpr;
  switch (period) {
    case 'daily':
      selectExpr = "DATE(invoice_date) as period";
      groupExpr = "DATE(invoice_date)";
      break;
    case 'weekly':
      selectExpr = "DATE(DATE_SUB(invoice_date, INTERVAL WEEKDAY(invoice_date) DAY)) as period";
      groupExpr = "DATE(DATE_SUB(invoice_date, INTERVAL WEEKDAY(invoice_date) DAY))";
      break;
    default: // monthly
      selectExpr = "DATE_FORMAT(invoice_date, '%Y-%m') as period";
      groupExpr = "DATE_FORMAT(invoice_date, '%Y-%m')";
  }

  let where = "WHERE tenant_id = ? AND status NOT IN " + NOT_REVENUE;
  const params = [req.tenant.id];
  if (date_from) { where += ' AND invoice_date >= ?'; params.push(date_from); }
  if (date_to) { where += ' AND invoice_date <= ?'; params.push(date_to); }
  where += siteFilter(req, params);

  const [rows] = await db.query(
    `SELECT ${selectExpr}, SUM(total_amount) as total_revenue, COUNT(*) as invoice_count
     FROM rv_invoice ${where}
     GROUP BY ${groupExpr}
     ORDER BY period`, params);

  res.json({ success: true, data: rows });
}));

// GET /api/v1/analytics/encounters-by-vet
router.get('/encounters-by-vet', asyncHandler(async (req, res) => {
  const { date_from, date_to } = req.query;
  let where = 'WHERE e.tenant_id = ?';
  const params = [req.tenant.id];
  if (date_from) { where += ' AND e.encounter_date >= ?'; params.push(date_from); }
  if (date_to) { where += ' AND e.encounter_date <= ?'; params.push(date_to); }
  where += siteFilter(req, params, 'e.site_id');

  const [rows] = await db.query(
    `SELECT CONCAT(u.first_name, ' ', u.last_name) as vet_name, COUNT(*) as count
     FROM rv_encounter e
     LEFT JOIN rv_users u ON e.vet_user_id = u.id
     ${where}
     GROUP BY e.vet_user_id, u.first_name, u.last_name
     ORDER BY count DESC`, params);

  res.json({ success: true, data: rows });
}));

// GET /api/v1/analytics/appointments-stats
router.get('/appointments-stats', asyncHandler(async (req, res) => {
  const now = new Date();
  const firstDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const lastDayStr = lastDay.toISOString().split('T')[0];

  let where = 'WHERE tenant_id = ? AND scheduled_date >= ? AND scheduled_date <= ?';
  const params = [req.tenant.id, firstDay, lastDayStr];
  where += siteFilter(req, params);

  const [rows] = await db.query(
    `SELECT status, COUNT(*) as count FROM rv_appointment ${where} GROUP BY status`, params);

  const stats = { scheduled: 0, completed: 0, cancelled: 0, no_show: 0 };
  for (const row of rows) {
    if (stats.hasOwnProperty(row.status)) {
      stats[row.status] = row.count;
    }
  }

  res.json({ success: true, data: stats });
}));

// GET /api/v1/analytics/top-products
router.get('/top-products', asyncHandler(async (req, res) => {
  let where = "WHERE s.tenant_id = ? AND s.status = 'completed'";
  const params = [req.tenant.id];
  where += siteFilter(req, params, 's.site_id');

  const [rows] = await db.query(
    `SELECT pr.name as product_name,
            SUM(sl.quantity) as total_quantity,
            SUM(sl.line_total) as total_revenue
     FROM rv_retail_sale_line sl
     JOIN rv_retail_sale s ON sl.sale_id = s.id
     JOIN rv_product pr ON sl.product_id = pr.id
     ${where}
     GROUP BY pr.id, pr.name
     ORDER BY total_quantity DESC
     LIMIT 10`, params);

  res.json({ success: true, data: rows });
}));

// GET /api/v1/analytics/vaccination-stats
router.get('/vaccination-stats', asyncHandler(async (req, res) => {
  let where = 'WHERE tenant_id = ? AND vaccination_date >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)';
  const params = [req.tenant.id];
  // Vaccinations have no site of their own: filter through their encounter
  const encounterParams = [];
  const encounterWhere = siteFilter(req, encounterParams);
  if (encounterWhere) { where += ` AND encounter_id IN (SELECT id FROM rv_encounter WHERE tenant_id = ?${encounterWhere})`; params.push(req.tenant.id, ...encounterParams); }

  const [rows] = await db.query(
    `SELECT DATE_FORMAT(vaccination_date, '%Y-%m') as month, COUNT(*) as count
     FROM rv_vaccination_event ${where}
     GROUP BY DATE_FORMAT(vaccination_date, '%Y-%m')
     ORDER BY month`, params);

  res.json({ success: true, data: rows });
}));

// GET /api/v1/analytics/stock-alerts
router.get('/stock-alerts', asyncHandler(async (req, res) => {
  let belowWhere = 'WHERE pr.tenant_id = ? AND pr.reorder_level > 0';
  const belowParams = [req.tenant.id];
  belowWhere += siteFilter(req, belowParams, 'loc.site_id');

  const [belowReorder] = await db.query(
    `SELECT pr.id, pr.name, pr.sku, pr.reorder_level,
            COALESCE(SUM(sl.quantity_on_hand), 0) as total_on_hand
     FROM rv_product pr
     LEFT JOIN rv_stock_lot sl ON pr.id = sl.product_id AND sl.quantity_on_hand > 0
     LEFT JOIN rv_stock_location loc ON sl.location_id = loc.id
     ${belowWhere}
     GROUP BY pr.id, pr.name, pr.sku, pr.reorder_level
     HAVING total_on_hand < pr.reorder_level
     ORDER BY (total_on_hand / pr.reorder_level) ASC
     LIMIT 20`, belowParams);

  let expiringWhere = 'WHERE pr.tenant_id = ? AND sl.quantity_on_hand > 0 AND sl.expiry_date IS NOT NULL AND sl.expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)';
  const expiringParams = [req.tenant.id];
  expiringWhere += siteFilter(req, expiringParams, 'loc.site_id');

  const [expiringSoon] = await db.query(
    `SELECT sl.id as lot_id, pr.name as product_name, pr.sku, sl.lot_number,
            sl.expiry_date, sl.quantity_on_hand
     FROM rv_stock_lot sl
     JOIN rv_product pr ON sl.product_id = pr.id
     LEFT JOIN rv_stock_location loc ON sl.location_id = loc.id
     ${expiringWhere}
     ORDER BY sl.expiry_date ASC
     LIMIT 20`, expiringParams);

  res.json({
    success: true,
    data: {
      below_reorder: belowReorder,
      expiring_soon: expiringSoon
    }
  });
}));

module.exports = router;
