const express = require('express');
const router = express.Router();
const db = require('../../config/db');
const asyncHandler = require('../../utils/asyncHandler');

// Enough for any single clinic; beyond that the map says the result is truncated
const MAX_POINTS = 2000;

/**
 * @swagger
 * /v1/map/points:
 *   get:
 *     summary: Geolocated clients and farms of the tenant, for the map view
 *     tags: [Map]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: layers
 *         schema: { type: string, example: "parties,farms" }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Points grouped by layer
 */
router.get('/points', asyncHandler(async (req, res) => {
  const tenantId = req.tenant.id;
  const layers = String(req.query.layers || 'parties,farms').split(',');
  const search = (req.query.search || '').trim();
  const like = `%${search}%`;
  const farmEnabled = !(req.subscription && req.subscription.features && req.subscription.features.farm === false);

  const data = { parties: [], farms: [] };
  let truncated = false;

  if (layers.includes('parties')) {
    let sql = `SELECT p.id, p.display_name AS name, p.client_code AS code, p.party_type, p.city, p.phone_primary AS phone,
                      p.geo_lat AS lat, p.geo_lng AS lng,
                      (SELECT COUNT(*) FROM rv_animal a WHERE a.owner_party_id = p.id AND a.is_alive = 1 AND a.archived_at IS NULL) AS animal_count
               FROM rv_party p
               WHERE p.tenant_id = ? AND p.status <> 'archived' AND p.geo_lat IS NOT NULL AND p.geo_lng IS NOT NULL`;
    const params = [tenantId];
    if (search) {
      sql += ' AND (p.display_name LIKE ? OR p.phone_primary LIKE ? OR p.city LIKE ?)';
      params.push(like, like, like);
    }
    sql += ' ORDER BY p.display_name LIMIT ?';
    params.push(MAX_POINTS + 1);
    const [rows] = await db.query(sql, params);
    if (rows.length > MAX_POINTS) { truncated = true; rows.pop(); }
    data.parties = rows;
  }

  if (layers.includes('farms') && farmEnabled) {
    let sql = `SELECT f.id, f.name, f.farm_code AS code, f.farm_type, f.city, f.gps_lat AS lat, f.gps_lng AS lng,
                      p.display_name AS owner_name
               FROM rv_farm f
               LEFT JOIN rv_party p ON p.id = f.owner_party_id
               WHERE f.tenant_id = ? AND f.is_active = 1 AND f.gps_lat IS NOT NULL AND f.gps_lng IS NOT NULL`;
    const params = [tenantId];
    if (search) {
      sql += ' AND (f.name LIKE ? OR f.city LIKE ? OR p.display_name LIKE ?)';
      params.push(like, like, like);
    }
    sql += ' ORDER BY f.name LIMIT ?';
    params.push(MAX_POINTS + 1);
    const [rows] = await db.query(sql, params);
    if (rows.length > MAX_POINTS) { truncated = true; rows.pop(); }
    data.farms = rows;
  }

  // DECIMAL columns come back as strings
  for (const list of [data.parties, data.farms]) {
    for (const row of list) { row.lat = Number(row.lat); row.lng = Number(row.lng); }
  }

  res.json({ success: true, data, truncated, farm_enabled: farmEnabled });
}));

module.exports = router;
