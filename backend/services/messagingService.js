/**
 * Unified Messaging Service
 * Routes messages to the appropriate channel (email, SMS, WhatsApp, phone)
 */

const { sendEmail, deliverEmail } = require('./emailService');
const { sendSMS, isSMSConfigured } = require('./smsService');
const { sendWhatsApp, isWhatsAppConfigured } = require('./whatsappService');

/**
 * Send a message via the specified channel
 * @param {Object} params
 * @param {'email'|'sms'|'whatsapp'|'phone'} params.channel
 * @param {string} params.to - Recipient (email address or phone number)
 * @param {string} params.message - Message body
 * @param {string} [params.subject] - Email subject (email channel only)
 * @param {string} [params.html] - Email HTML body, instead of the message in a paragraph
 * @param {number} [params.tenantId] - Tenant whose SMS connector should be used
 */
const escapeHtml = (str) => String(str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

async function sendMessage({ channel, to, message, subject, html, template, tenantId }) {
  switch (channel) {
    case 'email':
      return deliverEmail({
        to,
        subject: subject || 'RecallVET Notification',
        html: html || `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>`,
        text: message
      });

    case 'sms':
      return sendSMS({ to, message, tenantId });

    case 'whatsapp':
      return sendWhatsApp({ to, message, template });

    case 'phone':
      console.log(`[Phone] Manual call required to ${to}: ${message}`);
      return { sent: false, reason: 'Phone calls require manual action' };

    default:
      console.warn(`[Messaging] Unknown channel "${channel}", falling back to email`);
      return sendEmail({
        to,
        subject: subject || 'RecallVET Notification',
        html: `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>`,
        text: message
      });
  }
}

/**
 * Returns which messaging channels are currently configured
 */
function getAvailableChannels() {
  const channels = [
    { channel: 'email', configured: !!(process.env.SMTP_USER && process.env.SMTP_PASS) },
    { channel: 'sms', configured: isSMSConfigured() },
    { channel: 'whatsapp', configured: isWhatsAppConfigured() },
    { channel: 'phone', configured: false } // always manual
  ];
  return channels;
}

module.exports = { sendMessage, getAvailableChannels };
