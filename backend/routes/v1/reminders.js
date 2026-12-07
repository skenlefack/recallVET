const express = require('express');
const router = express.Router();
const { query, param } = require('express-validator');
const db = require('../../config/db');
const validate = require('../../middleware/validate');
const asyncHandler = require('../../utils/asyncHandler');
const { sendReminder, vaccinationTemplate } = require('../../services/reminderService');
const { isSMSAvailable } = require('../../services/smsService');
const { isWhatsAppConfigured } = require('../../services/whatsappService');

// GET /api/v1/reminders — reminder history (sent, failed, confirmed...)
router.get('/', [
  query('status').optional().isIn(['pending', 'sent', 'failed', 'skipped', 'confirmed']),
  query('type').optional().isIn(['vaccination', 'appointment']),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  validate
], asyncHandler(async (req, res) => {
  const { status, type, replied, page = 1, limit: rawLimit = 25 } = req.query;
  const limit = Math.min(parseInt(rawLimit) || 25, 100);
  const offset = (page - 1) * limit;
  let where = 'WHERE r.tenant_id = ?';
  const params = [req.tenant.id];
  if (status) { where += ' AND r.status = ?'; params.push(status); }
  if (type) { where += ' AND r.reminder_type = ?'; params.push(type); }
  if (replied === 'true') where += ' AND r.reply_text IS NOT NULL';

  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM rv_reminder_log r ${where}`, params);
  const [rows] = await db.query(
    `SELECT r.*, a.name AS animal_name, p.display_name AS owner_name
     FROM rv_reminder_log r
     LEFT JOIN rv_animal a ON a.id = r.animal_id
     LEFT JOIN rv_party p ON p.id = r.party_id
     ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  res.json({ success: true, data: rows, pagination: { total, page: parseInt(page), limit, totalPages: Math.ceil(total / limit) } });
}));

// GET /api/v1/reminders/stats — counters for the last 30 days + channel status
router.get('/stats', asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT status, COUNT(*) AS count FROM rv_reminder_log
     WHERE tenant_id = ? AND created_at >= NOW() - INTERVAL 30 DAY GROUP BY status`,
    [req.tenant.id]
  );
  const counts = Object.fromEntries(rows.map(r => [r.status, Number(r.count)]));
  res.json({
    success: true,
    data: {
      last_30_days: counts,
      channels: { sms: await isSMSAvailable(req.tenant.id), whatsapp: isWhatsAppConfigured(), email: !!process.env.SMTP_HOST }
    }
  });
}));

// GET /api/v1/reminders/upcoming?days=30 — vaccines due soon (queue to send / to follow up)
router.get('/upcoming', [
  query('days').optional().isInt({ min: 1, max: 365 }),
  validate
], asyncHandler(async (req, res) => {
  const days = parseInt(req.query.days) || 30;
  const [rows] = await db.query(
    `SELECT v.id, v.animal_id, v.product_name, v.next_due_date,
            a.name AS animal_name, p.id AS party_id, p.display_name AS owner_name, p.phone_primary, p.email,
            (SELECT MAX(r.sent_at) FROM rv_reminder_log r WHERE r.reminder_type = 'vaccination' AND r.reference_id = v.id AND r.status IN ('sent','confirmed')) AS last_reminder_at,
            (SELECT COUNT(*) FROM rv_reminder_log r WHERE r.reminder_type = 'vaccination' AND r.reference_id = v.id AND r.status = 'confirmed') AS confirmed
     FROM rv_vaccination_event v
     JOIN rv_animal a ON a.id = v.animal_id AND a.is_alive = 1
     JOIN rv_party p ON p.id = a.owner_party_id
     WHERE v.tenant_id = ?
       AND v.next_due_date BETWEEN CURDATE() - INTERVAL 30 DAY AND CURDATE() + INTERVAL ? DAY
       AND NOT EXISTS (
         SELECT 1 FROM rv_vaccination_event v2
         WHERE v2.animal_id = v.animal_id AND v2.product_name = v.product_name AND v2.vaccination_date > v.vaccination_date
       )
     ORDER BY v.next_due_date ASC
     LIMIT 500`,
    [req.tenant.id, days]
  );
  res.json({ success: true, data: rows });
}));

// POST /api/v1/reminders/vaccinations/:id/send — send a vaccine reminder now (manual, once per day)
router.post('/vaccinations/:id/send', [
  param('id').isInt({ min: 1 }),
  validate
], asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT v.id, v.animal_id, v.product_name, v.next_due_date, a.name AS animal_name,
            p.id AS party_id, p.phone_primary, p.whatsapp_number, p.email, p.preferred_channel,
            t.name AS clinic_name, t.default_language
     FROM rv_vaccination_event v
     JOIN rv_animal a ON a.id = v.animal_id
     JOIN rv_party p ON p.id = a.owner_party_id
     JOIN rv_tenant t ON t.id = v.tenant_id
     WHERE v.id = ? AND v.tenant_id = ?`,
    [req.params.id, req.tenant.id]
  );
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  const v = rows[0];
  if (!v.next_due_date) return res.status(400).json({ success: false, message: 'This vaccination has no due date.' });

  const lang = v.default_language === 'en' ? 'en' : 'fr';
  const date = new Date(v.next_due_date).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long' });
  const message = lang === 'en'
    ? `${v.clinic_name}: ${v.animal_name}'s ${v.product_name} vaccine is due on ${date}. Reply YES to book.`
    : `${v.clinic_name} : rappel du vaccin ${v.product_name} de ${v.animal_name} le ${date}. Répondez OUI pour prendre RDV.`;

  const outcome = await sendReminder({
    tenantId: req.tenant.id,
    type: 'vaccination',
    referenceId: v.id,
    stage: `MANUAL-${new Date().toISOString().slice(0, 10)}`,
    animalId: v.animal_id,
    party: { id: v.party_id, phone_primary: v.phone_primary, whatsapp_number: v.whatsapp_number, email: v.email, preferred_channel: v.preferred_channel },
    message,
    subject: lang === 'en' ? `Vaccination reminder for ${v.animal_name}` : `Rappel de vaccination pour ${v.animal_name}`,
    whatsappTemplate: vaccinationTemplate(v, 'MANUAL', lang)
  });

  const messages = {
    sent: 'Rappel envoyé',
    duplicate: 'Un rappel a déjà été envoyé aujourd\'hui pour ce vaccin',
    skipped: 'Aucun canal de contact utilisable pour ce client',
    failed: 'L\'envoi a échoué (voir l\'historique)'
  };
  res.status(outcome === 'sent' ? 200 : outcome === 'duplicate' ? 409 : 422)
    .json({ success: outcome === 'sent', message: messages[outcome], data: { outcome } });
}));

module.exports = router;
