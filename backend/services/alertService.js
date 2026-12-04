/**
 * Operational alerts by e-mail.
 *
 * Platform alerts go to ALERT_EMAIL (falls back to SMTP_FROM); alerts about a clinic's own
 * connector go to that clinic's owner. Never throws: an alert must not break the caller.
 */
const db = require('../config/db');
const logger = require('./logger');
const emailService = require('./emailService');

const platformRecipient = () => process.env.ALERT_EMAIL || process.env.SMTP_FROM || null;

async function tenantOwnerEmail(tenantId) {
  const [rows] = await db.query(
    `SELECT u.email FROM rv_user_tenant ut JOIN rv_users u ON u.id = ut.user_id
     WHERE ut.tenant_id = ? AND ut.role = 'owner' AND ut.is_active = 1 ORDER BY ut.id LIMIT 1`,
    [tenantId]
  );
  return rows[0]?.email || null;
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Send an alert; `tenantId` null = platform alert. `lines` are plain-text paragraphs. */
async function sendAlert({ tenantId = null, subject, lines }) {
  try {
    const to = tenantId ? await tenantOwnerEmail(tenantId) : platformRecipient();
    if (!to) {
      logger.warn(`[alert] no recipient for "${subject}"`);
      return false;
    }
    const sent = await emailService.sendEmail({
      to,
      subject,
      text: lines.join('\n\n'),
      html: lines.map(l => `<p>${escapeHtml(l)}</p>`).join('')
    });
    if (!sent) logger.error(`[alert] e-mail not sent: ${subject}`);
    return sent;
  } catch (err) {
    logger.error(`[alert] ${subject}: ${err.message}`);
    return false;
  }
}

module.exports = { sendAlert };
