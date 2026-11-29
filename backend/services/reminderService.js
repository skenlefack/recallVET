/**
 * Client reminders (vaccinations, appointments) — shared by the daily cron jobs and the SMS reply webhook.
 *
 * Every reminder stage is claimed in rv_reminder_log (unique on type + reference + stage) before sending,
 * so a job that runs twice, or on two instances, never sends the same reminder twice.
 */
const db = require('../config/db');
const logger = require('./logger');
const { sendMessage } = require('./messagingService');
const { isSMSConfigured, isSMSAvailable, normalizePhone } = require('./smsService');
const { isWhatsAppConfigured } = require('./whatsappService');
const { createNotification } = require('./notificationService');

// Vaccination reminder stages, relative to next_due_date (days)
const VACCINATION_STAGES = [
  { stage: 'D-7', offset: 7 },
  { stage: 'D-1', offset: 1 },
  { stage: 'D0', offset: 0 },
  { stage: 'OVERDUE-7', offset: -7 }
];

const POSITIVE_REPLIES = ['oui', 'yes', 'o', 'y', 'ok', 'd\'accord', 'daccord', '1'];
const NEGATIVE_REPLIES = ['non', 'no', 'n', '0', 'stop'];

const formatDate = (d, lang) => new Date(d).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long' });

/**
 * Choose the channel for a client: preferred channel when usable, otherwise SMS → WhatsApp → email.
 * WhatsApp needs an approved template for business-initiated messages.
 */
function pickChannel(party, { whatsappTemplate, smsAvailable = isSMSConfigured() } = {}) {
  const phone = party.whatsapp_number || party.phone_primary;
  const usable = {
    sms: smsAvailable && !!normalizePhone(party.phone_primary),
    whatsapp: isWhatsAppConfigured() && !!whatsappTemplate && !!normalizePhone(phone),
    email: !!party.email
  };
  const recipient = {
    sms: normalizePhone(party.phone_primary),
    whatsapp: normalizePhone(phone),
    email: party.email
  };
  const order = [party.preferred_channel, 'sms', 'whatsapp', 'email'].filter(c => c && usable[c]);
  const channel = order[0] || null;
  return channel ? { channel, recipient: recipient[channel] } : { channel: null, recipient: null };
}

/**
 * Claim then send one reminder stage. Returns 'sent' | 'failed' | 'skipped' | 'duplicate'.
 */
async function sendReminder({ tenantId, type, referenceId, stage, party, animalId, message, subject, whatsappTemplate }) {
  const smsAvailable = await isSMSAvailable(tenantId);
  const { channel, recipient } = pickChannel(party, { whatsappTemplate, smsAvailable });

  const [claim] = await db.query(
    `INSERT IGNORE INTO rv_reminder_log (tenant_id, reminder_type, reference_id, stage, party_id, animal_id, channel, recipient, message, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [tenantId, type, referenceId, stage, party.id || null, animalId || null, channel || 'sms', recipient, message, channel ? 'pending' : 'skipped']
  );
  if (!claim.affectedRows) return 'duplicate';
  const logId = claim.insertId;

  if (!channel) {
    await db.query("UPDATE rv_reminder_log SET error = 'No usable contact channel' WHERE id = ?", [logId]);
    return 'skipped';
  }

  const result = await sendMessage({ channel, to: recipient, message, subject, template: whatsappTemplate, tenantId });
  // emailService returns a boolean, SMS / WhatsApp return { sent, messageId, reason }
  const sent = result === true || !!(result && result.sent);
  await db.query(
    'UPDATE rv_reminder_log SET status = ?, sent_at = ?, provider_message_id = ?, error = ? WHERE id = ?',
    [sent ? 'sent' : 'failed', sent ? new Date() : null, result?.messageId || null,
      sent ? null : String(result?.reason || 'Send failed').slice(0, 500), logId]
  );
  return sent ? 'sent' : 'failed';
}

function vaccinationMessage(row, stage, lang) {
  const date = formatDate(row.next_due_date, lang);
  const contact = row.clinic_phone ? (lang === 'en' ? ` or call ${row.clinic_phone}` : ` ou appelez le ${row.clinic_phone}`) : '';
  if (lang === 'en') {
    return stage === 'OVERDUE-7'
      ? `${row.clinic_name}: ${row.animal_name}'s ${row.product_name} vaccine is overdue (due ${date}). Reply YES to book${contact}.`
      : `${row.clinic_name}: ${row.animal_name}'s ${row.product_name} vaccine is due on ${date}. Reply YES to book${contact}.`;
  }
  return stage === 'OVERDUE-7'
    ? `${row.clinic_name} : le vaccin ${row.product_name} de ${row.animal_name} est en retard (prévu le ${date}). Répondez OUI pour prendre RDV${contact}.`
    : `${row.clinic_name} : rappel du vaccin ${row.product_name} de ${row.animal_name} le ${date}. Répondez OUI pour prendre RDV${contact}.`;
}

/**
 * Vaccination recalls: D-7, D-1, D0 and 7 days overdue, for vaccines not already given again.
 */
async function runVaccinationReminders() {
  const stats = { sent: 0, failed: 0, skipped: 0, duplicate: 0 };
  for (const { stage, offset } of VACCINATION_STAGES) {
    const [rows] = await db.query(
      `SELECT v.id, v.tenant_id, v.animal_id, v.product_name, v.next_due_date,
              a.name AS animal_name,
              p.id AS party_id, p.display_name, p.phone_primary, p.whatsapp_number, p.email, p.preferred_channel,
              t.name AS clinic_name, t.default_language,
              (SELECT s.phone FROM rv_structure s WHERE s.tenant_id = t.id AND s.phone IS NOT NULL LIMIT 1) AS clinic_phone
       FROM rv_vaccination_event v
       JOIN rv_animal a ON a.id = v.animal_id AND a.is_alive = 1
       JOIN rv_party p ON p.id = a.owner_party_id AND p.status = 'active'
       JOIN rv_tenant t ON t.id = v.tenant_id
       WHERE v.next_due_date = CURDATE() + INTERVAL ? DAY
         AND NOT EXISTS (
           SELECT 1 FROM rv_vaccination_event v2
           WHERE v2.animal_id = v.animal_id AND v2.product_name = v.product_name AND v2.vaccination_date > v.vaccination_date
         )`,
      [offset]
    );

    for (const row of rows) {
      try {
        const lang = row.default_language === 'en' ? 'en' : 'fr';
        const outcome = await sendReminder({
          tenantId: row.tenant_id,
          type: 'vaccination',
          referenceId: row.id,
          stage,
          animalId: row.animal_id,
          party: { id: row.party_id, phone_primary: row.phone_primary, whatsapp_number: row.whatsapp_number, email: row.email, preferred_channel: row.preferred_channel },
          message: vaccinationMessage(row, stage, lang),
          subject: lang === 'en' ? `Vaccination reminder for ${row.animal_name}` : `Rappel de vaccination pour ${row.animal_name}`,
          whatsappTemplate: process.env.WHATSAPP_TEMPLATE_VACCINE_REMINDER
            ? { name: process.env.WHATSAPP_TEMPLATE_VACCINE_REMINDER, language: lang, params: [row.clinic_name, row.animal_name, row.product_name, formatDate(row.next_due_date, lang)] }
            : null
        });
        stats[outcome]++;
      } catch (err) {
        stats.failed++;
        logger.error(`Vaccination reminder #${row.id} (${stage}) failed: ${err.message}`);
      }
    }
  }
  logger.info(`Vaccination reminders done: ${JSON.stringify(stats)}`);
  return stats;
}

/**
 * Appointment reminders: the day before, for appointments flagged send_reminder.
 */
async function runAppointmentReminders() {
  const stats = { sent: 0, failed: 0, skipped: 0, duplicate: 0 };
  const [rows] = await db.query(
    `SELECT ap.id, ap.tenant_id, ap.animal_id, ap.scheduled_date, ap.start_time, ap.reminder_channel, ap.vet_user_id,
            an.name AS animal_name,
            p.id AS party_id, p.display_name, p.phone_primary, p.whatsapp_number, p.email, p.preferred_channel,
            t.name AS clinic_name, t.default_language
     FROM rv_appointment ap
     JOIN rv_animal an ON an.id = ap.animal_id
     JOIN rv_party p ON p.id = ap.party_id
     JOIN rv_tenant t ON t.id = ap.tenant_id
     WHERE ap.send_reminder = 1
       AND ap.scheduled_date = CURDATE() + INTERVAL 1 DAY
       AND ap.status IN ('scheduled', 'confirmed')`
  );

  for (const row of rows) {
    try {
      const lang = row.default_language === 'en' ? 'en' : 'fr';
      const date = formatDate(row.scheduled_date, lang);
      const time = row.start_time ? String(row.start_time).substring(0, 5) : null;
      const message = lang === 'en'
        ? `${row.clinic_name}: reminder, ${row.animal_name}'s appointment is tomorrow ${date}${time ? ' at ' + time : ''}. Reply YES to confirm.`
        : `${row.clinic_name} : rappel, RDV de ${row.animal_name} demain ${date}${time ? ' à ' + time : ''}. Répondez OUI pour confirmer.`;

      const outcome = await sendReminder({
        tenantId: row.tenant_id,
        type: 'appointment',
        referenceId: row.id,
        stage: 'D-1',
        animalId: row.animal_id,
        // The channel chosen on the appointment wins over the client's preference
        party: { id: row.party_id, phone_primary: row.phone_primary, whatsapp_number: row.whatsapp_number, email: row.email, preferred_channel: row.reminder_channel || row.preferred_channel },
        message,
        subject: lang === 'en' ? `Appointment reminder for ${row.animal_name}` : `Rappel de rendez-vous pour ${row.animal_name}`,
        whatsappTemplate: process.env.WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER
          ? { name: process.env.WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER, language: lang, params: [row.clinic_name, row.animal_name, date, time || ''] }
          : null
      });
      stats[outcome]++;

      if (row.vet_user_id && outcome !== 'duplicate') {
        await createNotification(row.tenant_id, row.vet_user_id, {
          type: 'info',
          title: 'Rappel : rendez-vous demain',
          body: `${row.animal_name} (${row.display_name}) - ${date}${time ? ' à ' + time : ''}`,
          event_type: 'appointment_reminder',
          data: { appointment_id: row.id, animal_id: row.animal_id }
        });
      }
    } catch (err) {
      stats.failed++;
      logger.error(`Appointment reminder #${row.id} failed: ${err.message}`);
    }
  }
  logger.info(`Appointment reminders done: ${JSON.stringify(stats)}`);
  return stats;
}

/**
 * Handle an inbound SMS / WhatsApp reply. Matches the latest reminder sent to that number in the last 14 days.
 * Returns { matched, action }.
 */
async function handleReply(from, text) {
  const phone = normalizePhone(from);
  if (!phone) return { matched: false };

  const [logs] = await db.query(
    `SELECT * FROM rv_reminder_log
     WHERE recipient = ? AND status IN ('sent', 'confirmed') AND sent_at >= NOW() - INTERVAL 14 DAY
     ORDER BY sent_at DESC LIMIT 1`,
    [phone]
  );
  if (!logs.length) return { matched: false };
  const log = logs[0];

  const word = String(text || '').trim().toLowerCase().split(/\s+/)[0].replace(/[.!,;]+$/, '');
  const action = POSITIVE_REPLIES.includes(word) ? 'confirmed' : NEGATIVE_REPLIES.includes(word) ? 'declined' : 'other';

  await db.query(
    'UPDATE rv_reminder_log SET reply_text = ?, status = IF(? = \'confirmed\', \'confirmed\', status), confirmed_at = IF(? = \'confirmed\', NOW(), confirmed_at) WHERE id = ?',
    [String(text || '').slice(0, 500), action, action, log.id]
  );

  if (action === 'confirmed' && log.reminder_type === 'appointment') {
    await db.query("UPDATE rv_appointment SET status = 'confirmed' WHERE id = ? AND tenant_id = ? AND status = 'scheduled'", [log.reference_id, log.tenant_id]);
  }

  // Tell the clinic team so someone follows up (book the vaccine, call back, ...)
  const [animals] = await db.query('SELECT name FROM rv_animal WHERE id = ?', [log.animal_id || 0]);
  const animal = animals[0] || { name: '' };
  const what = log.reminder_type === 'vaccination' ? 'rappel de vaccin' : 'rendez-vous';
  const title = action === 'confirmed'
    ? `Client OK pour le ${what}${animal.name ? ' de ' + animal.name : ''}`
    : action === 'declined'
      ? `Client indisponible pour le ${what}${animal.name ? ' de ' + animal.name : ''}`
      : `Réponse client au ${what}${animal.name ? ' de ' + animal.name : ''}`;
  const [staff] = await db.query(
    "SELECT user_id FROM rv_user_tenant WHERE tenant_id = ? AND is_active = 1 AND role IN ('owner', 'admin', 'vet', 'receptionist')",
    [log.tenant_id]
  );
  for (const { user_id } of staff) {
    await createNotification(log.tenant_id, user_id, {
      type: action === 'declined' ? 'warning' : 'info',
      title,
      body: `${phone} : « ${String(text || '').slice(0, 140)} »`,
      event_type: 'reminder_reply',
      data: { reminder_id: log.id, reminder_type: log.reminder_type, reference_id: log.reference_id, animal_id: log.animal_id }
    });
  }

  return { matched: true, action, reminderId: log.id };
}

module.exports = { runVaccinationReminders, runAppointmentReminders, handleReply, pickChannel, sendReminder };
