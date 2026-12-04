const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../../config/db');
const { auth } = require('../../middleware/auth');
const { getTenantSubscription } = require('../../services/subscriptionService');
const { generateSaasInvoicePDF } = require('../../services/pdfService');
const validate = require('../../middleware/validate');
const { updateProfile, changePassword } = require('../../validators/account');
const asyncHandler = require('../../utils/asyncHandler');
const { body, param } = require('express-validator');
const saasBilling = require('../../services/saasBillingService');
const { PaymentError } = require('../../services/paymentService');

// Multer config for avatar uploads
const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../../uploads/avatars');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `user_${req.user.id}_${Date.now()}${ext}`);
  }
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB
  fileFilter: (req, file, cb) => {
    if (['image/jpeg', 'image/png'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG and PNG images are allowed.'));
    }
  }
});

router.use(auth);

// Stripe helpers: online payment is optional, so answer 503 with a stable code when it is not configured
const isStripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;
const stripeNotConfigured = (res) => res.status(503).json({
  success: false,
  code: 'STRIPE_NOT_CONFIGURED',
  message: 'Online payment is not configured.'
});
// Checkout/portal return to the admin app billing page (FRONTEND_URL is the public website)
const billingReturnUrl = (query = '') =>
  `${process.env.ADMIN_URL || process.env.FRONTEND_URL || 'http://localhost:3011'}/settings/billing${query}`;

// GET /account/profile
router.get('/profile', asyncHandler(async (req, res) => {
  const [users] = await db.query(
    'SELECT id, email, first_name, last_name, phone, role, preferred_language, avatar_url, created_at FROM rv_users WHERE id = ?',
    [req.user.id]
  );
  res.json({ success: true, data: users[0] });
}));

// PUT /account/profile
router.put('/profile', updateProfile, validate, asyncHandler(async (req, res) => {
  const { first_name, last_name, phone, preferred_language } = req.body;
  await db.query(
    'UPDATE rv_users SET first_name = ?, last_name = ?, phone = ?, preferred_language = ? WHERE id = ?',
    [first_name, last_name, phone || null, preferred_language || 'fr', req.user.id]
  );
  res.json({ success: true, message: 'Profile updated.' });
}));

// PUT /account/password
router.put('/password', changePassword, validate, asyncHandler(async (req, res) => {
  const { current_password, new_password } = req.body;

  const [users] = await db.query('SELECT password_hash FROM rv_users WHERE id = ?', [req.user.id]);
  const isMatch = await bcrypt.compare(current_password, users[0].password_hash);
  if (!isMatch) {
    return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
  }

  const hash = await bcrypt.hash(new_password, 10);
  await db.query('UPDATE rv_users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
  res.json({ success: true, message: 'Password updated.' });
}));

// POST /account/avatar — Upload user avatar
router.post('/avatar', avatarUpload.single('avatar'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded.' });
  }

  const avatarUrl = `/uploads/avatars/${req.file.filename}`;

  // Get old avatar to clean up
  const [rows] = await db.query('SELECT avatar_url FROM rv_users WHERE id = ?', [req.user.id]);
  if (rows.length > 0 && rows[0].avatar_url) {
    const oldPath = path.join(__dirname, '../../', rows[0].avatar_url);
    if (fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  await db.query(
    'UPDATE rv_users SET avatar_url = ? WHERE id = ?',
    [avatarUrl, req.user.id]
  );

  res.json({ success: true, message: 'Avatar uploaded.', data: { avatar_url: avatarUrl } });
}));

// GET /account/subscription
router.get('/subscription', asyncHandler(async (req, res) => {
  const tenantId = req.headers['x-tenant-id'];
  if (!tenantId) {
    return res.status(400).json({ success: false, message: 'X-Tenant-Id header required.' });
  }

  // Verify user belongs to tenant
  const [ut] = await db.query(
    'SELECT id FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1',
    [req.user.id, tenantId]
  );
  if (ut.length === 0) {
    return res.status(403).json({ success: false, message: 'Access denied.' });
  }

  const sub = await getTenantSubscription(tenantId);
  res.json({ success: true, data: sub });
}));

// GET /account/invoices
router.get('/invoices', asyncHandler(async (req, res) => {
  const tenantId = req.headers['x-tenant-id'];
  if (!tenantId) return res.status(400).json({ success: false, message: 'X-Tenant-Id header required.' });

  const [ut] = await db.query(
    'SELECT id FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1',
    [req.user.id, tenantId]
  );
  if (ut.length === 0) return res.status(403).json({ success: false, message: 'Access denied.' });

  const [invoices] = await db.query(
    `SELECT si.*, sp.amount as paid_amount, sp.payment_method, sp.payment_date
     FROM rv_saas_invoice si
     LEFT JOIN rv_saas_payment sp ON si.id = sp.invoice_id
     WHERE si.tenant_id = ? ORDER BY si.created_at DESC`,
    [tenantId]
  );
  res.json({ success: true, data: invoices });
}));

// GET /account/invoices/:id/pdf - Generate SaaS invoice PDF
router.get('/invoices/:id/pdf', asyncHandler(async (req, res) => {
  const tenantId = req.headers['x-tenant-id'];
  if (!tenantId) return res.status(400).json({ success: false, message: 'X-Tenant-Id header required.' });

  const [ut] = await db.query(
    'SELECT id FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1',
    [req.user.id, tenantId]
  );
  if (ut.length === 0) return res.status(403).json({ success: false, message: 'Access denied.' });

  const [rows] = await db.query(
    `SELECT si.*, p.name_en as plan_name
     FROM rv_saas_invoice si
     LEFT JOIN rv_subscription sub ON si.subscription_id = sub.id
     LEFT JOIN rv_plan p ON sub.plan_id = p.id
     WHERE si.id = ? AND si.tenant_id = ?`,
    [req.params.id, tenantId]
  );
  if (rows.length === 0) return res.status(404).json({ success: false, message: 'Invoice not found.' });

  const [tenants] = await db.query('SELECT * FROM rv_tenant WHERE id = ?', [tenantId]);
  const tenantData = tenants[0] || { name: 'Clinic' };

  const invoiceData = rows[0];
  const buffer = await generateSaasInvoicePDF(invoiceData, tenantData);

  // Store PDF path reference
  const pdfPath = `/api/account/invoices/${req.params.id}/pdf`;
  await db.query('UPDATE rv_saas_invoice SET pdf_url = ? WHERE id = ?', [pdfPath, req.params.id]);

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="saas-invoice-${invoiceData.invoice_number || req.params.id}.pdf"`,
    'Content-Length': buffer.length
  });
  res.send(buffer);
}));

// ── Subscription payments by Mobile Money / card (platform payment connectors, see saasBillingService) ──

// Owner or admin of the clinic named by X-Tenant-Id; answers 400/403 itself and returns null when refused
async function billingTenant(req, res) {
  const tenantId = parseInt(req.headers['x-tenant-id'], 10);
  if (!tenantId) { res.status(400).json({ success: false, message: 'X-Tenant-Id header required.' }); return null; }
  const [[ut]] = await db.query(
    'SELECT role FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1', [req.user.id, tenantId]);
  if (!ut) { res.status(403).json({ success: false, message: 'Access denied.' }); return null; }
  if (!['owner', 'admin'].includes(ut.role)) {
    res.status(403).json({ success: false, message: 'Seuls le propriétaire et les administrateurs de la clinique gèrent l\'abonnement.' });
    return null;
  }
  return tenantId;
}

// GET /account/billing/methods — payment methods the platform accepts for subscriptions
router.get('/billing/methods', asyncHandler(async (req, res) => {
  res.json({ success: true, data: { methods: await saasBilling.availableMethods() } });
}));

// POST /account/billing/pay — pay a plan for one period
router.post('/billing/pay', [
  body('plan_code').isString().trim().notEmpty(),
  body('billing_cycle').isIn(['monthly', 'yearly']),
  body('method').isIn(Object.keys(saasBilling.METHODS)),
  body('phone').optional({ values: 'falsy' }).isString().isLength({ max: 30 }),
  validate
], asyncHandler(async (req, res) => {
  const tenantId = await billingTenant(req, res);
  if (!tenantId) return;
  try {
    const result = await saasBilling.startSubscriptionPayment({
      tenantId, userId: req.user.id, planCode: req.body.plan_code, billingCycle: req.body.billing_cycle,
      method: req.body.method, phone: req.body.phone
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    if (!(err instanceof PaymentError)) throw err;
    res.status(err.statusCode).json({ success: false, message: err.message, data: err.data || null });
  }
}));

// GET /account/billing/payments/:id?refresh=1 — follow a subscription payment
router.get('/billing/payments/:id', [param('id').isInt({ min: 1 }), validate], asyncHandler(async (req, res) => {
  const tenantId = await billingTenant(req, res);
  if (!tenantId) return;
  const tx = await saasBilling.getSubscriptionPayment(req.params.id, tenantId, { refresh: !!req.query.refresh });
  if (!tx) return res.status(404).json({ success: false, message: 'Not found' });
  res.json({ success: true, data: tx });
}));

// POST /account/checkout - Create Stripe checkout session
router.post('/checkout', asyncHandler(async (req, res) => {
  const tenantId = req.headers['x-tenant-id'];
  if (!tenantId) return res.status(400).json({ success: false, message: 'X-Tenant-Id header required.' });

  const [ut] = await db.query(
    'SELECT id FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1',
    [req.user.id, tenantId]
  );
  if (ut.length === 0) return res.status(403).json({ success: false, message: 'Access denied.' });

  const { plan_code, billing_cycle } = req.body;
  if (!plan_code || !billing_cycle) {
    return res.status(400).json({ success: false, message: 'plan_code and billing_cycle are required.' });
  }

  // Look up plan
  const [plans] = await db.query(
    'SELECT id, stripe_price_monthly, stripe_price_yearly FROM rv_plan WHERE code = ? AND is_active = 1',
    [plan_code]
  );
  if (plans.length === 0) {
    return res.status(404).json({ success: false, message: 'Plan not found.' });
  }

  const plan = plans[0];
  const priceId = billing_cycle === 'yearly' ? plan.stripe_price_yearly : plan.stripe_price_monthly;
  if (!priceId) {
    return res.status(400).json({ success: false, message: 'Stripe price not configured for this plan/cycle.' });
  }

  if (!isStripeConfigured()) return stripeNotConfigured(res);

  const { createCheckoutSession } = require('../../services/stripeService');
  const session = await createCheckoutSession(
    tenantId,
    priceId,
    billingReturnUrl('?success=true'),
    billingReturnUrl('?canceled=true')
  );

  res.json({ success: true, data: { url: session.url, session_id: session.id } });
}));

// POST /account/billing-portal - Create Stripe billing portal session
router.post('/billing-portal', asyncHandler(async (req, res) => {
  const tenantId = req.headers['x-tenant-id'];
  if (!tenantId) return res.status(400).json({ success: false, message: 'X-Tenant-Id header required.' });

  const [ut] = await db.query(
    'SELECT id FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1',
    [req.user.id, tenantId]
  );
  if (ut.length === 0) return res.status(403).json({ success: false, message: 'Access denied.' });

  const [tenants] = await db.query(
    'SELECT stripe_customer_id FROM rv_tenant WHERE id = ?',
    [tenantId]
  );
  if (tenants.length === 0 || !tenants[0].stripe_customer_id) {
    return res.status(400).json({ success: false, message: 'No Stripe customer found for this tenant.' });
  }

  if (!isStripeConfigured()) return stripeNotConfigured(res);

  const { createBillingPortalSession } = require('../../services/stripeService');
  const session = await createBillingPortalSession(
    tenants[0].stripe_customer_id,
    billingReturnUrl()
  );

  res.json({ success: true, data: { url: session.url } });
}));

// POST /account/cancel-subscription - Cancel subscription at period end
router.post('/cancel-subscription', asyncHandler(async (req, res) => {
  const tenantId = req.headers['x-tenant-id'];
  if (!tenantId) return res.status(400).json({ success: false, message: 'X-Tenant-Id header required.' });

  const [ut] = await db.query(
    'SELECT id FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1',
    [req.user.id, tenantId]
  );
  if (ut.length === 0) return res.status(403).json({ success: false, message: 'Access denied.' });

  const [subs] = await db.query(
    `SELECT id, stripe_subscription_id FROM rv_subscription WHERE tenant_id = ? AND status IN ('active', 'past_due') ORDER BY created_at DESC LIMIT 1`,
    [tenantId]
  );
  if (subs.length === 0) {
    return res.status(400).json({ success: false, message: 'No active Stripe subscription found.' });
  }
  if (!subs[0].stripe_subscription_id) {
    // Paid period by period (Mobile Money / card): nothing to stop at the aggregator, the period simply ends
    await db.query('UPDATE rv_subscription SET cancel_at_period_end = 1 WHERE id = ?', [subs[0].id]);
    return res.json({ success: true, message: 'Subscription will be cancelled at end of billing period.' });
  }

  if (!isStripeConfigured()) return stripeNotConfigured(res);

  const Stripe = require('stripe');
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  await stripe.subscriptions.update(subs[0].stripe_subscription_id, {
    cancel_at_period_end: true
  });

  await db.query(
    'UPDATE rv_subscription SET cancel_at_period_end = 1 WHERE stripe_subscription_id = ?',
    [subs[0].stripe_subscription_id]
  );

  res.json({ success: true, message: 'Subscription will be cancelled at end of billing period.' });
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
