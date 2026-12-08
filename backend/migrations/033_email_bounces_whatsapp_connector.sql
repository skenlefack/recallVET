-- ============================================================
-- Migration 033: undelivered e-mails and the WhatsApp connector
-- email_bounced_at / email_bounce_reason: set when the mail server returns a permanent failure for the
-- client's address (reminders then skip e-mail until the address is corrected).
-- rv_integration.category gains 'whatsapp': the Meta Cloud API account is configured by the superadmin.
-- ============================================================

SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_party' AND column_name = 'email_bounced_at');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_party ADD COLUMN email_bounced_at DATETIME DEFAULT NULL AFTER email, ADD COLUMN email_bounce_reason VARCHAR(255) DEFAULT NULL AFTER email_bounced_at', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_whatsapp = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_integration' AND column_name = 'category' AND column_type LIKE '%whatsapp%');
SET @sql = IF(@has_whatsapp = 0, "ALTER TABLE rv_integration MODIFY category ENUM('payment', 'sms', 'whatsapp') NOT NULL", 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
