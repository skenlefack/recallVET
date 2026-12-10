const db = require('../config/db');

/**
 * A clinic's own choices over the default role matrix (middleware/permissions.js), stored in
 * rv_role_permission as exceptions: { role: { permission: true|false } }. Kept in memory for a minute
 * so permission checks do not query the database on every request; saving clears the clinic's entry.
 */
const TTL_MS = 60 * 1000;
const cache = new Map();

async function getOverrides(tenantId) {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.overrides;
  const [rows] = await db.query('SELECT role, permission, allowed FROM rv_role_permission WHERE tenant_id = ?', [tenantId]);
  const overrides = {};
  for (const r of rows) (overrides[r.role] ??= {})[r.permission] = !!r.allowed;
  cache.set(tenantId, { at: Date.now(), overrides });
  return overrides;
}

/** Replaces the clinic's exceptions (rows: [{ role, permission, allowed }]). */
async function saveOverrides(tenantId, rows) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM rv_role_permission WHERE tenant_id = ?', [tenantId]);
    for (const r of rows) {
      await conn.query('INSERT INTO rv_role_permission (tenant_id, role, permission, allowed) VALUES (?, ?, ?, ?)',
        [tenantId, r.role, r.permission, r.allowed ? 1 : 0]);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
    cache.delete(tenantId);
  }
}

module.exports = { getOverrides, saveOverrides };
