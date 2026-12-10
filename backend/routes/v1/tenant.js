const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const validate = require('../../middleware/validate');
const asyncHandler = require('../../utils/asyncHandler');
const db = require('../../config/db');

// Interface languages (admin/src/locales)
const LANGUAGES = ['fr', 'en', 'pt', 'ar', 'es', 'sw'];
const { checkPlanLimit } = require('../../middleware/planLimits');
const { can, PERMISSIONS, ROLES, FIXED, roleAllows, grantedTo } = require('../../middleware/permissions');
const { getOverrides, saveOverrides } = require('../../services/rolePermissionService');
const { logAudit } = require('../../services/auditService');

// Multer config for logo uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../../uploads/logos');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `tenant_${req.tenant.id}_${Date.now()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB
  fileFilter: (req, file, cb) => {
    if (['image/jpeg', 'image/png'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG and PNG images are allowed.'));
    }
  }
});

// GET /api/v1/tenant/permissions — the member's role and, for each permission, whether it is granted
router.get('/permissions', asyncHandler(async (req, res) => {
  res.json({ success: true, data: { role: req.rvRole, permissions: await grantedTo(req) } });
}));

// The clinic's role matrix: for each role and permission, granted or not, and the default
async function roleMatrix(tenantId) {
  const overrides = await getOverrides(tenantId);
  return {
    roles: ROLES,
    permissions: Object.keys(PERMISSIONS).map(name => ({ name, editable: !FIXED.includes(name), defaults: PERMISSIONS[name] })),
    grid: Object.fromEntries(ROLES.map(role => [role, Object.fromEntries(Object.keys(PERMISSIONS).map(p => [p, roleAllows(role, p, overrides)]))]))
  };
}

// GET /api/v1/tenant/role-permissions — the matrix the clinic applies (settings "Rôles et droits")
router.get('/role-permissions', can('manageTenant'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await roleMatrix(req.tenant.id) });
}));

// PUT /api/v1/tenant/role-permissions — { grid: { role: { permission: true|false } } }
// Only what differs from the default matrix is stored; the owner and the FIXED permissions are not editable.
router.put('/role-permissions', can('manageTenant'), [
  body('grid').isObject().withMessage('grid is required'),
  validate
], asyncHandler(async (req, res) => {
  const rows = [];
  for (const [role, perms] of Object.entries(req.body.grid)) {
    if (!ROLES.includes(role) || role === 'owner' || typeof perms !== 'object' || perms === null) {
      return res.status(422).json({ success: false, message: `Role not editable: ${role}` });
    }
    for (const [permission, allowed] of Object.entries(perms)) {
      if (!PERMISSIONS[permission] || FIXED.includes(permission) || typeof allowed !== 'boolean') {
        return res.status(422).json({ success: false, message: `Permission not editable: ${permission}` });
      }
      if (allowed !== PERMISSIONS[permission].includes(role)) rows.push({ role, permission, allowed });
    }
  }
  await saveOverrides(req.tenant.id, rows);
  await logAudit(req.tenant.id, req.user.id, 'role_permissions', req.tenant.id, 'update', null, { exceptions: rows }, req.ip);
  res.json({ success: true, message: 'Role permissions updated.', data: await roleMatrix(req.tenant.id) });
}));

// GET /api/v1/tenant/countries — countries a clinic can choose, with what they bring (currency, VAT, time zone)
router.get('/countries', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT code, name_fr, name_en, currency, tax_label, default_tax_rate, phone_prefix, timezone,
            default_language, tax_id_label, business_register_label
     FROM rv_country WHERE is_active = 1 ORDER BY name_fr`);
  res.json({ success: true, data: rows });
}));

// GET /api/v1/tenant — Get current tenant details, with its country's settings and the VAT rate it applies
router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT t.id, t.name, t.slug, t.logo_url, t.address_line, t.city, t.region, t.country_code,
            t.phone, t.default_currency, t.default_tax_rate, t.tax_id, t.business_register, t.default_language, t.timezone,
            t.primary_color, t.secondary_color, t.custom_domain, t.email_footer, t.login_banner_url,
            c.name_fr AS country_name_fr, c.name_en AS country_name_en, c.currency AS country_currency,
            c.tax_label, c.default_tax_rate AS country_tax_rate, c.phone_prefix, c.tax_id_label,
            c.business_register_label, c.mobile_money_operators
     FROM rv_tenant t LEFT JOIN rv_country c ON c.code = t.country_code
     WHERE t.id = ?`,
    [req.tenant.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ success: false, message: 'Tenant not found.' });
  }

  const t = rows[0];
  // The clinic's own rate wins over its country's; 0 when neither is known
  const rate = t.default_tax_rate ?? t.country_tax_rate;
  res.json({ success: true, data: { ...t, tax_label: t.tax_label || 'TVA', effective_tax_rate: rate === null || rate === undefined ? 0 : Number(rate) } });
}));

// PUT /api/v1/tenant — Update tenant settings (owner/admin only)
router.put('/', can('manageTenant'), [
  body('name').optional().trim().isLength({ min: 1, max: 255 }).withMessage('Name must be between 1 and 255 characters'),
  body('phone').optional({ nullable: true }).trim().isLength({ max: 30 }).withMessage('Phone must be at most 30 characters'),
  body('address_line').optional({ nullable: true }).trim().isLength({ max: 255 }).withMessage('Address must be at most 255 characters'),
  body('city').optional({ nullable: true }).trim().isLength({ max: 100 }).withMessage('City must be at most 100 characters'),
  body('region').optional({ nullable: true }).trim().isLength({ max: 100 }).withMessage('Region must be at most 100 characters'),
  body('country_code').optional({ nullable: true }).trim().toUpperCase().isLength({ min: 2, max: 2 }).withMessage('Country code must be 2 letters'),
  body('default_currency').optional().trim().toUpperCase().matches(/^[A-Z]{3}$/).withMessage('Invalid currency'),
  body('default_tax_rate').optional({ values: 'null' }).isFloat({ min: 0, max: 100 }).withMessage('VAT rate must be between 0 and 100'),
  body('tax_id').optional({ nullable: true }).trim().isLength({ max: 50 }),
  body('business_register').optional({ nullable: true }).trim().isLength({ max: 50 }),
  body('default_language').optional().isIn(LANGUAGES).withMessage('Unsupported language'),
  body('timezone').optional().trim().isLength({ max: 50 }).withMessage('Timezone must be at most 50 characters'),
  body('primary_color').optional({ nullable: true }).trim().matches(/^#[0-9a-fA-F]{6}$/).withMessage('Primary color must be a valid hex color (e.g. #2563eb)'),
  body('secondary_color').optional({ nullable: true }).trim().matches(/^#[0-9a-fA-F]{6}$/).withMessage('Secondary color must be a valid hex color (e.g. #1e40af)'),
  body('custom_domain').optional({ nullable: true }).trim().isLength({ max: 255 }).withMessage('Custom domain must be at most 255 characters'),
  body('email_footer').optional({ nullable: true }).trim().isLength({ max: 2000 }).withMessage('Email footer must be at most 2000 characters'),
  body('login_banner_url').optional({ nullable: true }).trim().isURL().withMessage('Login banner URL must be a valid URL'),
  validate
], asyncHandler(async (req, res) => {
  // Only owner or admin can update tenant settings
  if (!['owner', 'admin'].includes(req.rvRole)) {
    return res.status(403).json({ success: false, message: 'Only owner or admin can update tenant settings.' });
  }

  const allowedFields = ['name', 'phone', 'address_line', 'city', 'region', 'country_code', 'default_currency', 'default_tax_rate', 'tax_id', 'business_register', 'default_language', 'timezone', 'primary_color', 'secondary_color', 'custom_domain', 'email_footer', 'login_banner_url'];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field] === '' && ['default_tax_rate', 'tax_id', 'business_register'].includes(field) ? null : req.body[field];
    }
  }

  if (updates.country_code) {
    const [[country]] = await db.query('SELECT code, currency FROM rv_country WHERE code = ?', [updates.country_code]);
    if (!country) return res.status(422).json({ success: false, message: 'Unknown country.' });
    // A new country brings its currency unless one is given
    if (updates.default_currency === undefined) updates.default_currency = country.currency;
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ success: false, message: 'No fields to update.' });
  }

  const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  const values = Object.values(updates);

  await db.query(
    `UPDATE rv_tenant SET ${setClauses}, updated_at = NOW() WHERE id = ?`,
    [...values, req.tenant.id]
  );

  res.json({ success: true, message: 'Tenant settings updated.' });
}));

// POST /api/v1/tenant/logo — Upload tenant logo (owner/admin only)
router.post('/logo', can('manageTenant'), (req, res, next) => {
  if (!['owner', 'admin'].includes(req.rvRole)) {
    return res.status(403).json({ success: false, message: 'Only owner or admin can upload the logo.' });
  }
  next();
}, upload.single('logo'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded.' });
  }

  const logoUrl = `/uploads/logos/${req.file.filename}`;

  // Get old logo to clean up
  const [rows] = await db.query('SELECT logo_url FROM rv_tenant WHERE id = ?', [req.tenant.id]);
  if (rows.length > 0 && rows[0].logo_url) {
    const oldPath = path.join(__dirname, '../../', rows[0].logo_url);
    if (fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  await db.query(
    'UPDATE rv_tenant SET logo_url = ?, updated_at = NOW() WHERE id = ?',
    [logoUrl, req.tenant.id]
  );

  res.json({ success: true, message: 'Logo uploaded.', data: { logo_url: logoUrl } });
}));

// ── Structures CRUD ──

// GET /api/v1/tenant/structures
router.get('/structures', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    'SELECT * FROM rv_structure WHERE tenant_id = ? ORDER BY name',
    [req.tenant.id]
  );
  res.json({ success: true, data: rows });
}));

// POST /api/v1/tenant/structures
router.post('/structures', can('manageTenant'), checkPlanLimit('structures'), [
  body('name').trim().notEmpty().withMessage('Structure name is required.'),
  body('type').optional().isIn(['clinic', 'pharmacy', 'farm_practice', 'mixed']),
  body('address').optional({ nullable: true }).trim(),
  body('phone').optional({ nullable: true }).trim().isLength({ max: 30 }),
  body('email').optional({ nullable: true }).isEmail(),
  validate
], asyncHandler(async (req, res) => {
  if (!['owner', 'admin'].includes(req.rvRole)) {
    return res.status(403).json({ success: false, message: 'Only owner or admin can manage structures.' });
  }
  const { name, type, address, phone, email } = req.body;
  const [result] = await db.query(
    'INSERT INTO rv_structure (tenant_id, name, type, address, phone, email) VALUES (?, ?, ?, ?, ?, ?)',
    [req.tenant.id, name, type || 'mixed', address || null, phone || null, email || null]
  );
  res.status(201).json({ success: true, data: { id: result.insertId } });
}));

// PUT /api/v1/tenant/structures/:id
router.put('/structures/:id', can('manageTenant'), [
  body('name').optional().trim().notEmpty(),
  body('type').optional().isIn(['clinic', 'pharmacy', 'farm_practice', 'mixed']),
  body('address').optional({ nullable: true }).trim(),
  body('phone').optional({ nullable: true }).trim().isLength({ max: 30 }),
  body('email').optional({ nullable: true }).isEmail(),
  validate
], asyncHandler(async (req, res) => {
  if (!['owner', 'admin'].includes(req.rvRole)) {
    return res.status(403).json({ success: false, message: 'Only owner or admin can manage structures.' });
  }
  // Verify structure belongs to tenant
  const [existing] = await db.query(
    'SELECT id FROM rv_structure WHERE id = ? AND tenant_id = ?',
    [req.params.id, req.tenant.id]
  );
  if (!existing.length) {
    return res.status(404).json({ success: false, message: 'Structure not found.' });
  }
  const allowedFields = ['name', 'type', 'address', 'phone', 'email', 'is_active'];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ success: false, message: 'No fields to update.' });
  }
  const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  await db.query(
    `UPDATE rv_structure SET ${setClauses}, updated_at = NOW() WHERE id = ? AND tenant_id = ?`,
    [...Object.values(updates), req.params.id, req.tenant.id]
  );
  res.json({ success: true, message: 'Structure updated.' });
}));

// ── Sites CRUD ──

// GET /api/v1/tenant/sites
router.get('/sites', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT s.*, st.name as structure_name
     FROM rv_site s
     JOIN rv_structure st ON s.structure_id = st.id
     WHERE st.tenant_id = ?
     ORDER BY st.name, s.name`,
    [req.tenant.id]
  );
  res.json({ success: true, data: rows });
}));

// POST /api/v1/tenant/sites
router.post('/sites', can('manageTenant'), [
  body('name').trim().notEmpty().withMessage('Site name is required.'),
  body('structure_id').isInt({ min: 1 }).withMessage('structure_id is required.'),
  body('address').optional({ nullable: true }).trim(),
  body('phone').optional({ nullable: true }).trim().isLength({ max: 30 }),
  validate
], asyncHandler(async (req, res) => {
  if (!['owner', 'admin'].includes(req.rvRole)) {
    return res.status(403).json({ success: false, message: 'Only owner or admin can manage sites.' });
  }
  // Verify structure belongs to tenant
  const [struct] = await db.query(
    'SELECT id FROM rv_structure WHERE id = ? AND tenant_id = ?',
    [req.body.structure_id, req.tenant.id]
  );
  if (!struct.length) {
    return res.status(404).json({ success: false, message: 'Structure not found.' });
  }
  const { name, structure_id, address, phone } = req.body;
  const [result] = await db.query(
    'INSERT INTO rv_site (structure_id, name, address, phone) VALUES (?, ?, ?, ?)',
    [structure_id, name, address || null, phone || null]
  );
  res.status(201).json({ success: true, data: { id: result.insertId } });
}));

// PUT /api/v1/tenant/sites/:id
router.put('/sites/:id', can('manageTenant'), [
  body('name').optional().trim().notEmpty(),
  body('address').optional({ nullable: true }).trim(),
  body('phone').optional({ nullable: true }).trim().isLength({ max: 30 }),
  validate
], asyncHandler(async (req, res) => {
  if (!['owner', 'admin'].includes(req.rvRole)) {
    return res.status(403).json({ success: false, message: 'Only owner or admin can manage sites.' });
  }
  // Verify site belongs to tenant via structure
  const [existing] = await db.query(
    `SELECT s.id FROM rv_site s
     JOIN rv_structure st ON s.structure_id = st.id
     WHERE s.id = ? AND st.tenant_id = ?`,
    [req.params.id, req.tenant.id]
  );
  if (!existing.length) {
    return res.status(404).json({ success: false, message: 'Site not found.' });
  }
  const allowedFields = ['name', 'address', 'phone', 'is_active'];
  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ success: false, message: 'No fields to update.' });
  }
  const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  await db.query(
    `UPDATE rv_site SET ${setClauses} WHERE id = ?`,
    [...Object.values(updates), req.params.id]
  );
  res.json({ success: true, message: 'Site updated.' });
}));

// Multer error handler
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, message: 'File too large. Maximum size is 2MB.' });
    }
    return res.status(400).json({ success: false, message: err.message });
  }
  if (err.message === 'Only JPEG and PNG images are allowed.') {
    return res.status(400).json({ success: false, message: err.message });
  }
  next(err);
});

module.exports = router;
