const cron = require('node-cron');
const logger = require('../services/logger');
const { reconcilePendingTransactions } = require('../services/paymentService');

// Every 2 minutes: poll pending Mobile Money transactions (missed webhooks) and expire stale ones
let running = false;
cron.schedule('*/2 * * * *', async () => {
  if (running) return;
  running = true;
  try {
    const stats = await reconcilePendingTransactions();
    if (stats.checked) logger.info(`Payment reconcile: ${JSON.stringify(stats)}`);
  } catch (err) {
    logger.error(`Payment reconcile job error: ${err.message}`);
  } finally {
    running = false;
  }
});

logger.info('Payment reconcile cron job scheduled (every 2 minutes)');
