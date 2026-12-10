const { body, param, query } = require('express-validator');
const E = require('./enums');

// ── Shared ──
const idParam = param('id').isInt({ min: 1 }).withMessage('Invalid ID.');
const paginationQuery = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100.')
];

// ── Animals ──
const createAnimal = [
  body('owner_party_id').isInt({ min: 1 }).withMessage('owner_party_id is required.'),
  body('species_id').isInt({ min: 1 }).withMessage('species_id is required.'),
  body('name').optional({ values: 'falsy' }).trim(),
  body('breed_id').optional({ values: 'falsy' }).isInt({ min: 1 }),
  body('sex').optional({ values: 'falsy' }).isIn(E.ANIMAL_SEX),
  body('date_of_birth').optional({ values: 'falsy' }).isISO8601().toDate(),
  body('weight_kg').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  body('microchip_number').optional({ values: 'falsy' }).trim(),
  body('identifiers').optional().isArray()
];

const updateAnimal = [
  idParam,
  body('species_id').optional().isInt({ min: 1 }),
  body('sex').optional({ values: 'falsy' }).isIn(E.ANIMAL_SEX),
  body('date_of_birth').optional({ values: 'falsy' }).isISO8601().toDate(),
  body('weight_kg').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  body('identifiers').optional().isArray()
];

// ── Parties ──
const createParty = [
  body('display_name').trim().notEmpty().withMessage('display_name is required.'),
  body('party_type').isIn(E.PARTY_TYPE).withMessage('Invalid party_type.'),
  body('email').optional({ values: 'falsy' }).isEmail().normalizeEmail(),
  body('phone_primary').optional({ values: 'falsy' }).trim(),
  body('country_code').optional({ values: 'falsy' }).isLength({ min: 2, max: 3 }),
  body('credit_limit').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  body('geo_lat').optional({ values: 'falsy' }).isFloat({ min: -90, max: 90 }).withMessage('geo_lat must be between -90 and 90.'),
  body('geo_lng').optional({ values: 'falsy' }).isFloat({ min: -180, max: 180 }).withMessage('geo_lng must be between -180 and 180.'),
  body('data_processing_consent').optional().isBoolean(),
  body('contacts').optional().isArray(),
  body('addresses').optional().isArray()
];

const updateParty = [
  idParam,
  body('display_name').optional().trim().notEmpty(),
  body('party_type').optional().isIn(E.PARTY_TYPE),
  body('email').optional({ values: 'falsy' }).isEmail().normalizeEmail(),
  body('credit_limit').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  body('geo_lat').optional({ values: 'falsy' }).isFloat({ min: -90, max: 90 }).withMessage('geo_lat must be between -90 and 90.'),
  body('geo_lng').optional({ values: 'falsy' }).isFloat({ min: -180, max: 180 }).withMessage('geo_lng must be between -180 and 180.'),
  body('data_processing_consent').optional().isBoolean(),
  body('contacts').optional().isArray(),
  body('addresses').optional().isArray()
];

// ── Appointments ──
const createAppointment = [
  body('animal_id').isInt({ min: 1 }).withMessage('animal_id is required.'),
  body('vet_user_id').isInt({ min: 1 }).withMessage('vet_user_id is required.'),
  body('scheduled_date').isISO8601().toDate().withMessage('Valid scheduled_date is required.'),
  body('party_id').optional({ values: 'falsy' }).isInt({ min: 1 }),
  body('site_id').optional({ values: 'falsy' }).isInt({ min: 1 }),
  body('appointment_type').optional({ values: 'falsy' }).isIn(E.APPOINTMENT_TYPE),
  body('urgency_level').optional({ values: 'falsy' }).isIn(E.URGENCY_LEVEL),
  body('booking_channel').optional({ values: 'falsy' }).isIn(E.BOOKING_CHANNEL),
  body('reminder_channel').optional({ values: 'falsy' }).isIn(E.REMINDER_CHANNEL),
  body('start_time').optional({ values: 'falsy' }).matches(/^\d{2}:\d{2}(:\d{2})?$/).withMessage('start_time must be HH:MM or HH:MM:SS.')
];

const updateAppointment = [
  idParam,
  body('scheduled_date').optional().isISO8601().toDate(),
  body(['start_time', 'end_time']).optional({ values: 'falsy' }).matches(/^\d{2}:\d{2}(:\d{2})?$/).withMessage('Times must be HH:MM or HH:MM:SS.'),
  body('status').optional().isIn(E.APPOINTMENT_STATUS),
  body('urgency_level').optional().isIn(E.URGENCY_LEVEL)
];

// ── Encounters ──
const createEncounter = [
  body('animal_id').isInt({ min: 1 }).withMessage('animal_id is required.'),
  body('party_id').isInt({ min: 1 }).withMessage('party_id is required.'),
  // Defaults to the logged-in user when omitted
  body('vet_user_id').optional({ values: 'falsy' }).isInt({ min: 1 }),
  body('encounter_type').optional({ values: 'falsy' }).isIn(E.ENCOUNTER_TYPE),
  body('temperature_c').optional({ values: 'falsy' }).isFloat({ min: 20, max: 50 }),
  body('heart_rate_bpm').optional({ values: 'falsy' }).isInt({ min: 0, max: 500 }),
  body('resp_rate_bpm').optional({ values: 'falsy' }).isInt({ min: 0, max: 200 }),
  body('weight_kg').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  body('secondary_diagnosis_codes').optional().isArray(),
  body('procedures_performed').optional().isArray(),
  body('lab_tests_requested').optional().isArray(),
  body('case_status').optional({ values: 'falsy' }).isIn(E.CASE_STATUS),
  body('status').optional({ values: 'falsy' }).isIn(E.ENCOUNTER_STATUS)
];

const updateEncounter = [
  idParam,
  body('temperature_c').optional({ values: 'falsy' }).isFloat({ min: 20, max: 50 }),
  body('heart_rate_bpm').optional({ values: 'falsy' }).isInt({ min: 0, max: 500 }),
  body('resp_rate_bpm').optional({ values: 'falsy' }).isInt({ min: 0, max: 200 }),
  body('weight_kg').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  body('case_status').optional({ values: 'falsy' }).isIn(E.CASE_STATUS),
  body('status').optional({ values: 'falsy' }).isIn(E.ENCOUNTER_STATUS)
];

// ── Vaccinations ──
const createVaccination = [
  body('animal_id').isInt({ min: 1 }).withMessage('animal_id is required.'),
  body('product_name').trim().notEmpty().withMessage('product_name is required.'),
  body('vaccination_date').isISO8601().toDate().withMessage('Valid vaccination_date is required.'),
  body('route').optional({ values: 'falsy' }).isIn(E.VACCINATION_ROUTE),
  body('dose_number').optional({ values: 'falsy' }).isInt({ min: 1 }),
  body('next_due_date').optional({ values: 'falsy' }).isISO8601().toDate(),
  body('expiry_date').optional({ values: 'falsy' }).isISO8601().toDate()
];

const updateVaccination = [
  idParam,
  body('route').optional({ values: 'falsy' }).isIn(E.VACCINATION_ROUTE),
  body('dose_number').optional({ values: 'falsy' }).isInt({ min: 1 })
];

// ── Prescriptions ──
const createPrescription = [
  body('animal_id').isInt({ min: 1 }).withMessage('animal_id is required.'),
  body('party_id').isInt({ min: 1 }).withMessage('party_id is required.'),
  body('prescription_date').optional().isISO8601().toDate(),
  body('valid_until').optional({ values: 'falsy' }).isISO8601().toDate(),
  body('lines').optional().isArray(),
  body('lines.*.product_name').optional().trim().notEmpty()
];

const updatePrescription = [
  idParam,
  body('status').optional().isIn(E.PRESCRIPTION_STATUS),
  body('valid_until').optional({ values: 'falsy' }).isISO8601().toDate(),
  body('lines').optional().isArray()
];

// ── Invoices ──
const invoiceLines = [
  body('lines').optional().isArray(),
  body('lines.*.description').trim().notEmpty().withMessage('Each line needs a description.').isLength({ max: 500 }),
  body('lines.*.quantity').optional().isFloat({ min: 0.01 }),
  body('lines.*.unit_price').optional().isFloat({ min: 0 }),
  body('lines.*.discount_percent').optional().isFloat({ min: 0, max: 100 }),
  body('lines.*.tax_rate').optional().isFloat({ min: 0, max: 100 }),
  body('lines.*.reference_type').optional({ values: 'falsy' }).isIn(E.INVOICE_LINE_TYPE),
  body('lines.*.reference_id').optional({ values: 'falsy' }).isInt({ min: 1 })
];

const createInvoice = [
  body('party_id').isInt({ min: 1 }).withMessage('party_id is required.'),
  body('invoice_date').optional().isISO8601().toDate(),
  body('due_date').optional({ values: 'falsy' }).isISO8601().toDate(),
  body('discount_amount').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  ...invoiceLines
];

const updateInvoice = [
  idParam,
  body('status').optional().isIn(E.INVOICE_STATUS),
  body('discount_amount').optional({ values: 'falsy' }).isFloat({ min: 0 }),
  ...invoiceLines
];

// ── Service catalogue ──
const serviceFields = [
  body('code').optional({ values: 'null' }).trim().isLength({ max: 30 }),
  body('category').optional().isIn(E.SERVICE_CATEGORY),
  body('unit_price').optional().isFloat({ min: 0 }).withMessage('unit_price must be a positive number.'),
  body('tax_rate').optional().isFloat({ min: 0, max: 100 }).withMessage('tax_rate must be between 0 and 100.'),
  body('is_active').optional().isBoolean()
];

const createService = [
  body('name').trim().notEmpty().withMessage('name is required.').isLength({ max: 255 }),
  ...serviceFields
];

const updateService = [
  idParam,
  body('name').optional().trim().notEmpty().isLength({ max: 255 }),
  ...serviceFields
];

const recordPayment = [
  idParam,
  body('amount').isFloat({ min: 0.01 }).withMessage('amount is required and must be positive.'),
  body('payment_method').optional({ values: 'falsy' }).isIn(E.INVOICE_PAYMENT_METHOD),
  body('payment_date').optional().isISO8601().toDate()
];

// ── Shared helpers for optional fields ──
const optId = (f) => body(f).optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage(`${f} must be a positive integer.`);
const optDate = (f) => body(f).optional({ values: 'falsy' }).isISO8601().withMessage(`${f} must be a valid date.`);
const optText = (f, max = 5000) => body(f).optional({ values: 'falsy' }).isString().isLength({ max }).withMessage(`${f} is too long.`);

// ── Hospitalizations ──
const createHospitalization = [
  body('animal_id').isInt({ min: 1 }).withMessage('animal_id est requis'),
  body('reason').trim().notEmpty().withMessage('reason est requis').isLength({ max: 5000 }),
  optId('encounter_id'),
  optText('cage_number', 50),
  optDate('admission_date'),
  optText('diet_instructions'), optText('medications'),
  body('status').optional().isIn(['admitted', 'discharged', 'transferred', 'deceased'])
];

const updateHospitalization = [
  idParam,
  optId('encounter_id'),
  optText('cage_number', 50),
  body('reason').optional().trim().notEmpty().isLength({ max: 5000 }),
  optDate('admission_date'), optDate('discharge_date'),
  optText('diet_instructions'), optText('medications'),
  body('status').optional().isIn(['admitted', 'discharged', 'transferred', 'deceased'])
];

// ── Surgeries ──
const surgeryFields = [
  optId('encounter_id'), optId('surgeon_id'), optId('assistant_id'),
  optText('anesthesia_type', 255),
  optText('pre_op_notes'), optText('post_op_notes'), optText('complications'),
  optDate('scheduled_date'), optDate('start_time'), optDate('end_time'),
  body('status').optional().isIn(['planned', 'in_progress', 'completed', 'cancelled'])
];

const createSurgery = [
  body('animal_id').isInt({ min: 1 }).withMessage('animal_id est requis'),
  body('procedure_name').trim().notEmpty().withMessage('procedure_name est requis').isLength({ max: 255 }),
  ...surgeryFields
];

const updateSurgery = [
  idParam,
  body('procedure_name').optional().trim().notEmpty().isLength({ max: 255 }),
  ...surgeryFields
];

// ── Lab ──
const createLabRequest = [
  body('animal_id').isInt({ min: 1 }).withMessage('animal_id est requis'),
  body('test_type').trim().notEmpty().withMessage('test_type est requis').isLength({ max: 100 }),
  body('test_name').trim().notEmpty().withMessage('test_name est requis').isLength({ max: 255 }),
  optId('encounter_id'),
  body('priority').optional().isIn(['routine', 'urgent']),
  optText('notes')
];

const updateLabRequest = [
  idParam,
  body('test_type').optional().trim().notEmpty().isLength({ max: 100 }),
  body('test_name').optional().trim().notEmpty().isLength({ max: 255 }),
  body('priority').optional().isIn(['routine', 'urgent']),
  body('status').optional().isIn(['requested', 'in_progress', 'completed', 'cancelled']),
  optText('notes')
];

const createLabResults = [
  idParam,
  body('results').isArray({ min: 1, max: 200 }).withMessage('results array is required'),
  body('results.*.parameter_name').trim().notEmpty().withMessage('parameter_name is required').isLength({ max: 255 }),
  body('results.*.result_value').optional({ values: 'null' }).isLength({ max: 255 }),
  body('results.*.unit').optional({ values: 'null' }).isLength({ max: 50 }),
  body('results.*.reference_range').optional({ values: 'null' }).isLength({ max: 100 }),
  body('results.*.is_abnormal').optional().isBoolean()
];

// ── Vaccination protocols ──
const protocolFields = [
  optId('species_id'), optId('vaccine_type_id'),
  body('dose_number').optional().isInt({ min: 1, max: 50 }),
  body('interval_days').optional().isInt({ min: 0, max: 3650 }),
  body('age_start_weeks').optional({ values: 'null' }).isInt({ min: 0, max: 1000 }),
  optText('notes')
];

const createProtocol = [
  body('name').trim().notEmpty().withMessage('name is required').isLength({ max: 255 }),
  ...protocolFields
];

const updateProtocol = [
  idParam,
  body('name').optional().trim().notEmpty().isLength({ max: 255 }),
  ...protocolFields
];

module.exports = {
  paginationQuery, idParam,
  createAnimal, updateAnimal,
  createParty, updateParty,
  createAppointment, updateAppointment,
  createEncounter, updateEncounter,
  createVaccination, updateVaccination,
  createPrescription, updatePrescription,
  createInvoice, updateInvoice, recordPayment,
  createHospitalization, updateHospitalization,
  createSurgery, updateSurgery,
  createLabRequest, updateLabRequest, createLabResults,
  createProtocol, updateProtocol,
  createService, updateService
};
