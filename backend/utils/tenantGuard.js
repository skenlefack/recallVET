/**
 * Tenant ownership checks for foreign keys received in request bodies.
 * Prevents a tenant from referencing (and mutating) rows that belong to another tenant.
 */

// Tables with a direct tenant_id column
const TENANT_TABLES = new Set([
  'rv_product', 'rv_stock_lot', 'rv_stock_location', 'rv_supplier',
  'rv_purchase_order', 'rv_goods_receipt', 'rv_prescription',
  'rv_animal', 'rv_party', 'rv_retail_sale', 'rv_dispense_transaction',
  'rv_encounter'
]);

// Child tables scoped through their parent's tenant_id
const CHILD_TABLES = {
  rv_prescription_line: { parent: 'rv_prescription', fk: 'prescription_id' },
  rv_purchase_order_line: { parent: 'rv_purchase_order', fk: 'po_id' }
};

class TenantOwnershipError extends Error {
  constructor(table, id) {
    super(`Referenced record not found: ${table.replace(/^rv_/, '')} #${id}.`);
    this.statusCode = 404;
  }
}

/**
 * Throws a 404 error unless the row `id` of `table` belongs to `tenantId`.
 * Null/undefined ids are ignored (optional references).
 * Returns the row when found.
 */
async function assertOwned(db, table, id, tenantId) {
  if (id === null || id === undefined || id === '') return null;

  let rows;
  if (TENANT_TABLES.has(table)) {
    [rows] = await db.query(`SELECT * FROM ${table} WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  } else if (CHILD_TABLES[table]) {
    const { parent, fk } = CHILD_TABLES[table];
    [rows] = await db.query(
      `SELECT c.* FROM ${table} c JOIN ${parent} p ON p.id = c.${fk} WHERE c.id = ? AND p.tenant_id = ?`,
      [id, tenantId]
    );
  } else {
    throw new Error(`tenantGuard: unsupported table ${table}`);
  }

  if (!rows.length) throw new TenantOwnershipError(table, id);
  return rows[0];
}

/**
 * Throws a 404 error unless `userId` is an active member of `tenantId` (e.g. surgeon, assistant).
 */
async function assertMember(db, userId, tenantId) {
  if (userId === null || userId === undefined || userId === '') return;
  const [rows] = await db.query(
    'SELECT 1 FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1',
    [userId, tenantId]
  );
  if (!rows.length) throw new TenantOwnershipError('rv_users', userId);
}

module.exports = { assertOwned, assertMember, TenantOwnershipError };
