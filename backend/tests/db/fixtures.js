const crypto = require('crypto');
const db = require('../../config/db');
const { generateTestToken } = require('../helpers');

/**
 * Creates an isolated tenant (unique slug) with an owner and an active enterprise subscription.
 * Returns { tenantId, userId, email, token, auth } where auth() adds the headers to a supertest request.
 */
async function createTenant(label = 'Clinique') {
  const uid = crypto.randomBytes(5).toString('hex');
  const [u] = await db.query(
    `INSERT INTO rv_users (email, password_hash, first_name, last_name, role, status)
     VALUES (?, 'x', 'Test', ?, 'user', 'active')`, [`db-${uid}@test.local`, label]);
  const [t] = await db.query(
    `INSERT INTO rv_tenant (name, slug, is_active) VALUES (?, ?, 1)`, [`${label} ${uid}`, `test-${uid}`]);
  await db.query(`INSERT INTO rv_user_tenant (user_id, tenant_id, role, is_active) VALUES (?, ?, 'owner', 1)`, [u.insertId, t.insertId]);
  const [[plan]] = await db.query(`SELECT id FROM rv_plan WHERE code = 'enterprise'`);
  await db.query(`INSERT INTO rv_subscription (tenant_id, plan_id, status) VALUES (?, ?, 'active')`, [t.insertId, plan.id]);

  const token = generateTestToken({ id: u.insertId, email: `db-${uid}@test.local` });
  return {
    tenantId: t.insertId,
    userId: u.insertId,
    email: `db-${uid}@test.local`,
    token,
    auth: (req) => req.set('Authorization', `Bearer ${token}`).set('X-Tenant-Id', String(t.insertId))
  };
}

module.exports = { createTenant, db };
