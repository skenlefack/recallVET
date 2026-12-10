/**
 * Client reminders (vaccinations, appointments) — shared by the daily cron jobs and the SMS reply webhook.
 *
 * Every reminder stage is claimed in rv_reminder_log (unique on type + reference + stage) before sending,
 * so a job that runs twice, or on two instances, never sends the same reminder twice.
 */
const crypto = require('crypto');
const db = require('../config/db');
const logger = require('./logger');
const { sendMessage } = require('./messagingService');
const { isSMSConfigured, isSMSAvailable, normalizePhone } = require('./smsService');
const { isWhatsAppConfigured, templateLanguage, getConfig: whatsappConfig, refreshConfig: refreshWhatsAppConfig } = require('./whatsappService');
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

// E-mail first (free, no sender registration), then WhatsApp, then SMS for clients without an address.
// Override with REMINDER_CHANNEL_ORDER.
const DEFAULT_CHANNEL_ORDER = ['email', 'whatsapp', 'sms'];

/**
 * Usable channels for a client, best first: preferred channel, then REMINDER_CHANNEL_ORDER.
 * WhatsApp needs an approved template for business-initiated messages.
 * Returns [{ channel, recipient }].
 */
function channelCandidates(party, { whatsappTemplate, smsAvailable = isSMSConfigured() } = {}) {
  const phone = party.whatsapp_number || party.phone_primary;
  const usable = {
    sms: smsAvailable && !!normalizePhone(party.phone_primary),
    whatsapp: isWhatsAppConfigured() && !!whatsappTemplate && !!normalizePhone(phone),
    // An address the mail server rejected is skipped until the clinic corrects it
    email: !!party.email && !party.email_bounced_at
  };
  const recipient = {
    sms: normalizePhone(party.phone_primary),
    whatsapp: normalizePhone(phone),
    email: party.email
  };
  const configured = (process.env.REMINDER_CHANNEL_ORDER || '').split(',').map(c => c.trim()).filter(c => c in usable);
  const order = [party.preferred_channel, ...(configured.length ? configured : DEFAULT_CHANNEL_ORDER), ...DEFAULT_CHANNEL_ORDER];
  return [...new Set(order)].filter(c => c && usable[c]).map(channel => ({ channel, recipient: recipient[channel] }));
}

/** First usable channel for a client, or { channel: null, recipient: null }. */
function pickChannel(party, options) {
  return channelCandidates(party, options)[0] || { channel: null, recipient: null };
}

/** WhatsApp template named by an env variable, in a language it was approved in. */
function whatsappTemplate(name, lang, params) {
  return name ? { name, language: templateLanguage(lang), params } : null;
}

/** Vaccine recall template; overdue recalls use their own template when one was approved. */
function vaccinationTemplate(row, stage, lang) {
  return whatsappTemplate(
    (stage === 'OVERDUE-7' && whatsappConfig().templates.overdue) || whatsappConfig().templates.vaccine,
    lang,
    [row.clinic_name, row.animal_name, row.product_name, formatDate(row.next_due_date, templateLanguage(lang))]
  );
}

const escapeHtml = (str) => String(str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Signature of the confirmation link sent by e-mail (nobody can confirm another client's reminder). */
function confirmToken(logId) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET || 'recallvet').update(`reminder-confirm:${logId}`).digest('hex').slice(0, 32);
}

function confirmUrl(logId) {
  const base = (process.env.PUBLIC_API_URL || 'https://api.recallvet.com').replace(/\/+$/, '');
  return `${base}/api/public/reminders/${logId}/confirm?t=${confirmToken(logId)}`;
}

/**
 * E-mail version of a reminder: clients cannot answer "OUI" by e-mail, so they get a button instead.
 * Returns { text, html }.
 */
function reminderEmail({ logId, type, lang, message }) {
  const url = confirmUrl(logId);
  const label = type === 'appointment'
    ? (lang === 'en' ? 'I confirm the appointment' : 'Je confirme le rendez-vous')
    : (lang === 'en' ? 'I would like to book' : 'Je souhaite prendre rendez-vous');
  return {
    text: `${message}\n\n${label} : ${url}`,
    html: `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>
<p style="margin:24px 0;"><a href="${url}" style="display:inline-block;padding:12px 24px;background:#0d9488;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;">${escapeHtml(label)}</a></p>
<p style="color:#6b7280;font-size:12px;">RecallVET</p>`
  };
}

/**
 * Claim then send one reminder stage, falling back to the next channel when one fails.
 * emailMessage is the text used when the reminder goes by e-mail (without the "reply YES" instruction).
 * Returns 'sent' | 'failed' | 'skipped' | 'duplicate'.
 */
async function sendReminder({ tenantId, type, referenceId, stage, party, animalId, message, emailMessage, lang = 'fr', subject, whatsappTemplate }) {
  await refreshWhatsAppConfig();
  const smsAvailable = await isSMSAvailable(tenantId);
  const candidates = channelCandidates(party, { whatsappTemplate, smsAvailable });
  const { channel, recipient } = candidates[0] || { channel: null, recipient: null };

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

  const email = reminderEmail({ logId, type, lang, message: emailMessage || message });
  const { sent, used, messageId, errors } = await sendFirst(candidates, { message, subject, template: whatsappTemplate, tenantId, email });
  await db.query(
    'UPDATE rv_reminder_log SET status = ?, channel = ?, recipient = ?, sent_at = ?, provider_message_id = ?, error = ? WHERE id = ?',
    [sent ? 'sent' : 'failed', used.channel, used.recipient, sent ? new Date() : null, messageId,
      errors.length ? errors.join(' | ').slice(0, 500) : null, logId]
  );
  return sent ? 'sent' : 'failed';
}

/**
 * Try each candidate channel in turn until one accepts the message.
 * Returns { sent, used: { channel, recipient }, messageId, errors }; errors lists the channels that failed.
 */
async function sendFirst(candidates, { message, subject, template, tenantId, email }) {
  const errors = [];
  for (const candidate of candidates) {
    const content = candidate.channel === 'email' && email ? { message: email.text, html: email.html } : { message };
    const result = await sendMessage({ channel: candidate.channel, to: candidate.recipient, ...content, subject, template, tenantId });
    // emailService returns a boolean, SMS / WhatsApp return { sent, messageId, reason }
    if (result === true || (result && result.sent)) {
      return { sent: true, used: candidate, messageId: result?.messageId || null, errors };
    }
    errors.push(`${candidate.channel}: ${result?.reason || 'Send failed'}`);
  }
  return { sent: false, used: candidates[candidates.length - 1], messageId: null, errors };
}

/**
 * WhatsApp delivery status from the Meta webhook. Records delivered / read; when Meta reports a failure
 * (typically 131026: the number has no WhatsApp) sends the same reminder through the next channel.
 * Returns 'updated' | 'fallback_sent' | 'fallback_failed' | 'ignored'.
 */
async function handleWhatsAppStatus({ id, status, errors }) {
  if (!id || !status) return 'ignored';
  if (status === 'delivered' || status === 'read') {
    const [res] = await db.query(
      `UPDATE rv_reminder_log SET delivered_at = COALESCE(delivered_at, NOW())${status === 'read' ? ', read_at = COALESCE(read_at, NOW())' : ''}
       WHERE provider_message_id = ? AND channel = 'whatsapp'`,
      [id]
    );
    return res.affectedRows ? 'updated' : 'ignored';
  }
  if (status !== 'failed') return 'ignored';

  const [logs] = await db.query("SELECT * FROM rv_reminder_log WHERE provider_message_id = ? AND channel = 'whatsapp'", [id]);
  const log = logs[0];
  if (!log) return 'ignored';
  const error = errors?.[0];
  const reason = `whatsapp: ${error ? `${error.code} ${error.title || error.message || ''}`.trim() : 'failed'}`;

  // Claim the fallback first: Meta retries webhooks and the same failure must not send two SMS
  const [claim] = await db.query(
    "UPDATE rv_reminder_log SET status = 'failed', error = ? WHERE id = ? AND channel = 'whatsapp' AND status = 'sent'",
    [reason.slice(0, 500), log.id]
  );
  if (!claim.affectedRows) return 'ignored';

  return resendAfterFailure(log, reason, 'whatsapp');
}

/**
 * Same reminder through the next channels after the provider reported, after sending, that it was not
 * delivered. The log row must already be claimed (status 'failed').
 * Returns 'fallback_sent' | 'fallback_failed'.
 */
async function resendAfterFailure(log, reason, failedChannel) {
  const [parties] = await db.query('SELECT id, phone_primary, whatsapp_number, email, email_bounced_at FROM rv_party WHERE id = ?', [log.party_id || 0]);
  const candidates = parties.length
    ? channelCandidates({ ...parties[0], preferred_channel: null }, { smsAvailable: await isSMSAvailable(log.tenant_id) })
      .filter(c => c.channel !== failedChannel)
    : [];
  if (!candidates.length) return 'fallback_failed';

  const subject = log.reminder_type === 'vaccination' ? 'Rappel de vaccination' : 'Rappel de rendez-vous';
  const result = await sendFirst(candidates, { message: log.message, subject, tenantId: log.tenant_id });
  await db.query(
    'UPDATE rv_reminder_log SET status = ?, channel = ?, recipient = ?, sent_at = ?, provider_message_id = ?, error = ? WHERE id = ?',
    [result.sent ? 'sent' : 'failed', result.used.channel, result.used.recipient, result.sent ? new Date() : log.sent_at,
      result.messageId, [reason, ...result.errors].join(' | ').slice(0, 500), log.id]
  );
  return result.sent ? 'fallback_sent' : 'fallback_failed';
}

/**
 * Permanent delivery failure of an e-mail (bounce read from the sender mailbox).
 * Flags the address on every client using it, so reminders skip it until it is corrected, and resends a
 * reminder sent to it through the next channel.
 * messageIds: Message-IDs quoted in the bounce (the original message). Returns 'fallback_sent' |
 * 'fallback_failed' | 'flagged' (no reminder concerned) | 'ignored'.
 */
async function handleEmailBounce({ recipient, messageIds = [], reason }) {
  const address = String(recipient || '').trim().toLowerCase();
  if (!address) return 'ignored';
  const detail = String(reason || 'adresse refusée par le serveur de messagerie').slice(0, 255);
  await db.query(
    'UPDATE rv_party SET email_bounced_at = NOW(), email_bounce_reason = ? WHERE LOWER(email) = ? AND email_bounced_at IS NULL',
    [detail, address]
  );

  const ids = messageIds.map(id => String(id).trim()).filter(Boolean);
  const [logs] = ids.length
    ? await db.query(
      "SELECT * FROM rv_reminder_log WHERE channel = 'email' AND provider_message_id IN (?) ORDER BY id DESC LIMIT 1",
      [ids.flatMap(id => [id, id.replace(/^<|>$/g, ''), `<${id.replace(/^<|>$/g, '')}>`])]
    )
    : [[]];
  const log = logs[0];
  if (!log || String(log.recipient).toLowerCase() !== address) return 'flagged';

  // Claim first: the same bounce is read again until it leaves the mailbox window
  const error = `email: ${detail}`;
  const [claim] = await db.query(
    "UPDATE rv_reminder_log SET status = 'failed', error = ? WHERE id = ? AND channel = 'email' AND status = 'sent'",
    [error.slice(0, 500), log.id]
  );
  if (!claim.affectedRows) return 'ignored';
  return resendAfterFailure(log, error, 'email');
}

/** Vaccine recall text; the e-mail version points to the button instead of asking for a reply. */
function vaccinationMessage(row, stage, lang, { email = false } = {}) {
  const date = formatDate(row.next_due_date, lang);
  const contact = row.clinic_phone ? (lang === 'en' ? ` or call ${row.clinic_phone}` : ` ou appelez le ${row.clinic_phone}`) : '';
  if (lang === 'en') {
    const action = email ? `To book, use the button below${contact}.` : `Reply YES to book${contact}.`;
    return stage === 'OVERDUE-7'
      ? `${row.clinic_name}: ${row.animal_name}'s ${row.product_name} vaccine is overdue (due ${date}). ${action}`
      : `${row.clinic_name}: ${row.animal_name}'s ${row.product_name} vaccine is due on ${date}. ${action}`;
  }
  const action = email ? `Pour prendre rendez-vous, utilisez le bouton ci-dessous${contact}.` : `Répondez OUI pour prendre RDV${contact}.`;
  return stage === 'OVERDUE-7'
    ? `${row.clinic_name} : le vaccin ${row.product_name} de ${row.animal_name} est en retard (prévu le ${date}). ${action}`
    : `${row.clinic_name} : rappel du vaccin ${row.product_name} de ${row.animal_name} le ${date}. ${action}`;
}

/**
 * Vaccination recalls: D-7, D-1, D0 and 7 days overdue, for vaccines not already given again.
 */
async function runVaccinationReminders() {
  const stats = { sent: 0, failed: 0, skipped: 0, duplicate: 0 };
  await refreshWhatsAppConfig();
  for (const { stage, offset } of VACCINATION_STAGES) {
    const [rows] = await db.query(
      `SELECT v.id, v.tenant_id, v.animal_id, v.product_name, v.next_due_date,
              a.name AS animal_name,
              p.id AS party_id, p.display_name, p.phone_primary, p.whatsapp_number, p.email, p.email_bounced_at, p.preferred_channel,
              t.name AS clinic_name, t.default_language,
              (SELECT s.phone FROM rv_structure s WHERE s.tenant_id = t.id AND s.phone IS NOT NULL LIMIT 1) AS clinic_phone
       FROM rv_vaccination_event v
       JOIN rv_animal a ON a.id = v.animal_id AND a.is_alive = 1 AND a.archived_at IS NULL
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
          party: { id: row.party_id, phone_primary: row.phone_primary, whatsapp_number: row.whatsapp_number, email: row.email, email_bounced_at: row.email_bounced_at, preferred_channel: row.preferred_channel },
          message: vaccinationMessage(row, stage, lang),
          emailMessage: vaccinationMessage(row, stage, lang, { email: true }),
          lang,
          subject: lang === 'en' ? `Vaccination reminder for ${row.animal_name}` : `Rappel de vaccination pour ${row.animal_name}`,
          whatsappTemplate: vaccinationTemplate(row, stage, lang)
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
  await refreshWhatsAppConfig();
  const [rows] = await db.query(
    `SELECT ap.id, ap.tenant_id, ap.animal_id, ap.scheduled_date, ap.start_time, ap.reminder_channel, ap.vet_user_id,
            an.name AS animal_name,
            p.id AS party_id, p.display_name, p.phone_primary, p.whatsapp_number, p.email, p.email_bounced_at, p.preferred_channel,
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
      const when = lang === 'en'
        ? `${row.clinic_name}: reminder, ${row.animal_name}'s appointment is tomorrow ${date}${time ? ' at ' + time : ''}.`
        : `${row.clinic_name} : rappel, RDV de ${row.animal_name} demain ${date}${time ? ' à ' + time : ''}.`;
      const message = `${when} ${lang === 'en' ? 'Reply YES to confirm.' : 'Répondez OUI pour confirmer.'}`;
      const emailMessage = `${when} ${lang === 'en' ? 'Please confirm with the button below.' : 'Merci de confirmer avec le bouton ci-dessous.'}`;

      const outcome = await sendReminder({
        tenantId: row.tenant_id,
        type: 'appointment',
        referenceId: row.id,
        stage: 'D-1',
        animalId: row.animal_id,
        // The channel chosen on the appointment wins over the client's preference
        party: { id: row.party_id, phone_primary: row.phone_primary, whatsapp_number: row.whatsapp_number, email: row.email, email_bounced_at: row.email_bounced_at, preferred_channel: row.reminder_channel || row.preferred_channel },
        message,
        emailMessage,
        lang,
        subject: lang === 'en' ? `Appointment reminder for ${row.animal_name}` : `Rappel de rendez-vous pour ${row.animal_name}`,
        whatsappTemplate: whatsappTemplate(
          whatsappConfig().templates.appointment,
          lang,
          [row.clinic_name, row.animal_name, formatDate(row.scheduled_date, templateLanguage(lang)),
            time || (templateLanguage(lang) === 'en' ? 'the agreed time' : "l'heure convenue")]
        )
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
  await afterReply(log, action, phone, text);

  return { matched: true, action, reminderId: log.id };
}

/** Confirms the appointment when relevant and tells the clinic team so someone follows up. */
async function afterReply(log, action, from, text) {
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
      body: `${from} : « ${String(text || '').slice(0, 140)} »`,
      event_type: 'reminder_reply',
      data: { reminder_id: log.id, reminder_type: log.reminder_type, reference_id: log.reference_id, animal_id: log.animal_id }
    });
  }
}

/**
 * Reminder behind an e-mail confirmation link, with what the confirmation page shows.
 * Returns null when the link is invalid.
 */
async function getConfirmLink(logId, token) {
  const expected = confirmToken(logId);
  if (typeof token !== 'string' || token.length !== expected.length
    || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return null;
  const [rows] = await db.query(
    `SELECT r.*, a.name AS animal_name, t.name AS clinic_name, t.default_language
     FROM rv_reminder_log r
     LEFT JOIN rv_animal a ON a.id = r.animal_id
     JOIN rv_tenant t ON t.id = r.tenant_id
     WHERE r.id = ? AND r.channel = 'email'`,
    [logId]
  );
  return rows[0] || null;
}

/**
 * Confirmation from the e-mail button. Returns 'confirmed' | 'already' | 'expired' | 'invalid'.
 */
async function confirmByLink(logId, token) {
  const log = await getConfirmLink(logId, token);
  if (!log) return 'invalid';
  if (log.status === 'confirmed') return 'already';
  // A double click or a second tab must not notify the team twice
  const [claim] = await db.query(
    `UPDATE rv_reminder_log SET status = 'confirmed', confirmed_at = NOW(), reply_text = ?
     WHERE id = ? AND status = 'sent' AND sent_at >= NOW() - INTERVAL 30 DAY`,
    ['Confirmé par e-mail', log.id]
  );
  if (!claim.affectedRows) return log.status === 'sent' ? 'expired' : 'invalid';
  // The client's answer is recorded: a failure to notify the team must not show them an error
  try {
    await afterReply(log, 'confirmed', log.recipient, "Confirmé avec le bouton de l'e-mail");
  } catch (err) {
    logger.error(`Reminder #${log.id} confirmed by e-mail, team not notified: ${err.message}`);
  }
  return 'confirmed';
}

module.exports = {
  runVaccinationReminders, runAppointmentReminders, handleReply, handleWhatsAppStatus, handleEmailBounce, pickChannel, channelCandidates,
  sendReminder, vaccinationMessage, vaccinationTemplate, getConfirmLink, confirmByLink, confirmUrl
};
