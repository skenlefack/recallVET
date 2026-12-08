/**
 * Undelivered e-mails. The SMTP server accepts a message and only later sends a delivery status
 * notification (DSN, "Mail Delivery System") to the sender mailbox when the recipient address does not exist.
 * This service reads those notifications over IMAP and hands permanent failures to reminderService.
 *
 * Env (disabled while BOUNCE_IMAP_HOST is empty):
 *   BOUNCE_IMAP_HOST   e.g. mail.infomaniak.com
 *   BOUNCE_IMAP_PORT   default 993 (TLS)
 *   BOUNCE_IMAP_USER / BOUNCE_IMAP_PASS   default SMTP_USER / SMTP_PASS (the sender mailbox)
 *   BOUNCE_MAILBOX     default INBOX
 *
 * The mailbox is only read: messages are neither moved nor marked as read (people use that inbox).
 * The last days are read again on every run; reminderService ignores a bounce it already handled.
 */
const { ImapFlow } = require('imapflow');
const logger = require('./logger');
const { handleEmailBounce } = require('./reminderService');

const LOOKBACK_DAYS = 3;

const isEnabled = () => !!process.env.BOUNCE_IMAP_HOST;

/**
 * Permanent failures in a raw DSN message: [{ recipient, status, reason, messageIds }].
 * Temporary failures (4.x.x, "delayed") are left out: the server keeps trying.
 * ownMessageId: Message-ID of the notification itself, so only the original message's id is kept.
 */
function parseBounce(source, ownMessageId = null) {
  // Unfold header continuation lines
  const text = String(source || '').replace(/\r?\n[ \t]+/g, ' ');
  const own = ownMessageId ? String(ownMessageId).trim().toLowerCase() : null;
  const messageIds = [...new Set([...text.matchAll(/^Message-ID:\s*(<[^>\s]+>)/gim)].map(m => m[1]))]
    .filter(id => id.toLowerCase() !== own);

  const failures = [];
  // One block per recipient in the message/delivery-status part
  for (const match of text.matchAll(/^Final-Recipient:\s*[^;\n]*;\s*<?([^\s>]+@[^\s>]+)>?[^\n]*\n([\s\S]*?)(?=^Final-Recipient:|^--|^Content-Type:|$(?![\s\S]))/gim)) {
    const block = match[2];
    const status = (block.match(/^Status:\s*([245]\.\d{1,3}\.\d{1,3})/im) || [])[1];
    const action = (block.match(/^Action:\s*(\w+)/im) || [])[1];
    if (!status || !status.startsWith('5') || (action && action.toLowerCase() !== 'failed')) continue;
    const diagnostic = (block.match(/^Diagnostic-Code:\s*(?:[^;\n]*;\s*)?([^\n]+)/im) || [])[1];
    failures.push({
      recipient: match[1].toLowerCase(),
      status,
      reason: (diagnostic ? `${status} ${diagnostic}` : status).replace(/\s+/g, ' ').trim().slice(0, 255),
      messageIds
    });
  }
  return failures;
}

/**
 * Is a fetched message (envelope + Content-Type header) a delivery notification?
 * Sent by MAILER-DAEMON / postmaster, or a multipart/report of type delivery-status.
 */
function isBounceNotice(msg) {
  const from = (msg?.envelope?.from || []).map(a => String(a.address || '').toLowerCase());
  if (from.some(a => a.startsWith('mailer-daemon@') || a.startsWith('postmaster@'))) return true;
  const contentType = String(msg?.headers || '').replace(/\r?\n[ \t]+/g, ' ').toLowerCase();
  return contentType.includes('multipart/report') && contentType.includes('delivery-status');
}

/** Read the recent delivery notifications and record the permanent failures. Returns counters. */
async function processBounces() {
  const stats = { checked: 0, bounces: 0, fallback_sent: 0, fallback_failed: 0, flagged: 0, ignored: 0 };
  if (!isEnabled()) return stats;

  const client = new ImapFlow({
    host: process.env.BOUNCE_IMAP_HOST,
    port: parseInt(process.env.BOUNCE_IMAP_PORT, 10) || 993,
    secure: true,
    auth: {
      user: process.env.BOUNCE_IMAP_USER || process.env.SMTP_USER,
      pass: process.env.BOUNCE_IMAP_PASS || process.env.SMTP_PASS
    },
    logger: false
  });

  await client.connect();
  const lock = await client.getMailboxLock(process.env.BOUNCE_MAILBOX || 'INBOX');
  try {
    const since = new Date(Date.now() - LOOKBACK_DAYS * 24 * 3600 * 1000);
    // Only SINCE goes to the server: Infomaniak's IMAP answers FROM / HEADER searches with nothing,
    // even for a MAILER-DAEMON notice, so the sender / report type is checked here
    const uids = [];
    for await (const m of client.fetch({ since }, { uid: true, envelope: true, headers: ['content-type'] }, { uid: true })) {
      if (isBounceNotice(m)) uids.push(m.uid);
    }

    for (const uid of uids) {
      // imapflow reads the source with BODY.PEEK[]: the message stays unread
      const msg = await client.fetchOne(String(uid), { source: true, envelope: true }, { uid: true });
      if (!msg?.source) continue;
      stats.checked++;
      for (const failure of parseBounce(msg.source.toString('utf8'), msg.envelope?.messageId)) {
        stats.bounces++;
        try {
          const outcome = await handleEmailBounce(failure);
          stats[outcome] = (stats[outcome] || 0) + 1;
          if (outcome !== 'ignored') logger.info(`E-mail to ${failure.recipient} bounced (${failure.status}): ${outcome}`);
        } catch (err) {
          logger.error(`Bounce for ${failure.recipient} not recorded: ${err.message}`);
        }
      }
    }
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
  return stats;
}

module.exports = { processBounces, parseBounce, isBounceNotice, isEnabled };
