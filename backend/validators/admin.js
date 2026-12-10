const { body, param } = require('express-validator');

const updateDemoRequest = [
  param('id').isInt({ min: 1 }).withMessage('Invalid ID.'),
  body('status').isIn(['pending', 'contacted', 'scheduled', 'completed', 'rejected']).withMessage('Invalid status.'),
  body('notes').optional({ values: 'falsy' }).trim()
];

// Country settings edited by the superadmin
const updateCountry = [
  param('code').matches(/^[A-Z]{2}$/).withMessage('Invalid country code.'),
  body('name_fr').optional().trim().notEmpty().isLength({ max: 100 }),
  body('name_en').optional().trim().notEmpty().isLength({ max: 100 }),
  body('currency').optional().trim().toUpperCase().matches(/^[A-Z]{3}$/).withMessage('Currency must be an ISO code (e.g. XAF).'),
  body('tax_label').optional().trim().notEmpty().isLength({ max: 20 }),
  body('default_tax_rate').optional({ values: 'null' }).isFloat({ min: 0, max: 100 }).withMessage('VAT rate must be between 0 and 100.'),
  body('phone_prefix').optional().trim().matches(/^\+\d{1,4}$/).withMessage('Phone prefix must look like +237.'),
  body('timezone').optional().trim().notEmpty().isLength({ max: 50 }),
  body('default_language').optional().isIn(['fr', 'en', 'pt', 'ar', 'es', 'sw']),
  body(['tax_id_label', 'business_register_label']).optional({ values: 'null' }).trim().isLength({ max: 50 }),
  body('mobile_money_operators').optional({ values: 'null' }).trim().isLength({ max: 255 }),
  body('is_active').optional().isBoolean()
];

module.exports = { updateDemoRequest, updateCountry };
