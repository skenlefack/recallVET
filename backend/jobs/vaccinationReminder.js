const cron = require('node-cron');
const logger = require('../services/logger');
const { runVaccinationReminders } = require('../services/reminderService');

// Every day at 8:30 AM (Africa/Douala): vaccine recalls at D-7, D-1, D0 and 7 days overdue
cron.schedule('30 8 * * *', async () => {
  try {
    await runVaccinationReminders();
  } catch (err) {
    logger.error(`Vaccination reminder job error: ${err.message}`);
  }
}, { timezone: process.env.CRON_TIMEZONE || 'Africa/Douala' });

logger.info('Vaccination reminder cron job scheduled (daily at 8:30 AM)');
