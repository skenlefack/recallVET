const cron = require('node-cron');
const logger = require('../services/logger');
const { runAppointmentReminders } = require('../services/reminderService');

// Every day at 8:00 AM (Africa/Douala): reminders for tomorrow's appointments
cron.schedule('0 8 * * *', async () => {
  try {
    await runAppointmentReminders();
  } catch (err) {
    logger.error(`Appointment reminder job error: ${err.message}`);
  }
}, { timezone: process.env.CRON_TIMEZONE || 'Africa/Douala' });

logger.info('Appointment reminder cron job scheduled (daily at 8:00 AM)');
