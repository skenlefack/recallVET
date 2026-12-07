-- ============================================================
-- Migration 031: WhatsApp delivery receipts on reminders
-- delivered_at / read_at come from the Meta status webhook; the index finds the reminder from the
-- message id Meta sends back (and the failed ones to resend by SMS).
-- ============================================================

SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_reminder_log' AND column_name = 'delivered_at');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_reminder_log ADD COLUMN delivered_at DATETIME DEFAULT NULL AFTER sent_at, ADD COLUMN read_at DATETIME DEFAULT NULL AFTER delivered_at', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx_exists = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'rv_reminder_log' AND index_name = 'idx_reminder_provider_msg');
SET @sql = IF(@idx_exists = 0, 'ALTER TABLE rv_reminder_log ADD INDEX idx_reminder_provider_msg (provider_message_id)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
