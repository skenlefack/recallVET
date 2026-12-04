const cron = require('node-cron');
const logger = require('../services/logger');
const { runDailyBilling } = require('../services/saasBillingService');

// Every day at 00:30: renewal reminders, past_due at the period end, expiry after the grace period
cron.schedule('30 0 * * *', async () => {
  try {
    const stats = await runDailyBilling();
    logger.info(`Subscription billing: ${JSON.stringify(stats)}`);
  } catch (err) {
    logger.error(`Subscription billing failed: ${err.message}`);
  }
});

console.log('Subscription billing cron job scheduled (daily at 00:30)');
