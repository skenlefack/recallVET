/**
 * Allowed values of MySQL ENUM columns — the database schema (migrations/*.sql) is the source of truth.
 * Validators must use these lists so that a value accepted by the API can always be stored.
 */
module.exports = {
  // 004_party_animal.sql
  PARTY_TYPE: ['individual', 'organization', 'institution', 'association'],
  CUSTOMER_SEGMENT: ['private', 'farm', 'institution', 'association'],
  PREFERRED_CHANNEL: ['sms', 'whatsapp', 'email', 'phone'],
  ANIMAL_SEX: ['M', 'F', 'unknown', 'neutered_M', 'neutered_F'],

  // 005_encounters.sql
  APPOINTMENT_TYPE: ['consultation', 'vaccination', 'surgery', 'follow_up', 'grooming', 'other'],
  URGENCY_LEVEL: ['normal', 'urgent', 'emergency'],
  BOOKING_CHANNEL: ['phone', 'whatsapp', 'walk_in', 'web', 'referral'],
  REMINDER_CHANNEL: ['sms', 'whatsapp', 'email'],
  APPOINTMENT_STATUS: ['scheduled', 'confirmed', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show'],
  ENCOUNTER_TYPE: ['consultation', 'follow_up', 'emergency', 'vaccination', 'surgery'],
  CASE_STATUS: ['open', 'monitoring', 'resolved', 'referred', 'deceased'],
  ENCOUNTER_STATUS: ['draft', 'in_progress', 'completed', 'signed'],

  // 006_vaccination_rx.sql
  VACCINATION_ROUTE: ['SC', 'IM', 'oral', 'intranasal', 'IV', 'topical'],
  PRESCRIPTION_STATUS: ['draft', 'active', 'dispensed', 'partially_dispensed', 'cancelled', 'expired'],

  // 007_pharmacy.sql
  PRODUCT_UNIT: ['unit', 'box', 'bottle', 'vial', 'kg', 'g', 'ml', 'l', 'dose', 'tablet', 'sachet'],
  LOCATION_TYPE: ['main_store', 'dispensary', 'fridge', 'quarantine', 'mobile'],
  // Manual movements only (receipt / dispense / sale are created by their own workflows)
  MANUAL_MOVEMENT_TYPE: ['transfer', 'adjustment_in', 'adjustment_out', 'return', 'expired', 'damaged'],
  RETAIL_PAYMENT_METHOD: ['cash', 'card', 'mobile_money', 'credit', 'cheque'],

  // 008_farm.sql
  FARM_TYPE: ['livestock', 'mixed', 'poultry', 'dairy', 'aquaculture', 'apiculture'],
  HERD_PURPOSE: ['breeding', 'fattening', 'dairy', 'layer', 'mixed', 'other'],
  VISIT_TYPE: ['routine', 'emergency', 'vaccination_campaign', 'inspection', 'follow_up', 'advisory'],
  VISIT_STATUS: ['planned', 'in_progress', 'completed', 'report_sent'],
  HEALTH_EVENT_TYPE: ['disease_outbreak', 'mortality', 'abortion', 'treatment', 'vaccination_mass', 'quarantine', 'test_result', 'observation'],
  HEALTH_EVENT_STATUS: ['active', 'monitoring', 'resolved', 'escalated'],

  // 009_invoicing.sql
  INVOICE_STATUS: ['draft', 'sent', 'paid', 'partially_paid', 'overdue', 'cancelled', 'refunded'],
  INVOICE_PAYMENT_METHOD: ['cash', 'card', 'mobile_money', 'cheque', 'bank_transfer', 'credit'],
  INVOICE_LINE_TYPE: ['consultation', 'vaccination', 'product', 'service', 'hospitalization', 'surgery', 'lab', 'other'],

  // 034_service_catalog.sql
  SERVICE_CATEGORY: ['consultation', 'vaccination', 'surgery', 'hospitalization', 'lab', 'imaging', 'care', 'other']
};
