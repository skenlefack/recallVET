const cron = require('node-cron');
const logger = require('../services/logger');
const { processBounces, isEnabled } = require('../services/emailBounceService');

// Every 15 minutes: read the "undelivered mail" notifications of the sender mailbox
let running = false;
cron.schedule('*/15 * * * *', async () => {
  if (running || !isEnabled()) return;
  running = true;
  try {
    const stats = await processBounces();
    if (stats.bounces) logger.info(`E-mail bounces: ${JSON.stringify(stats)}`);
  } catch (err) {
    logger.error(`E-mail bounce job error: ${err.message}`);
  } finally {
    running = false;
  }
});

logger.info(`E-mail bounce cron job scheduled (every 15 minutes${isEnabled() ? '' : ', inactive until BOUNCE_IMAP_HOST is set'})`);
