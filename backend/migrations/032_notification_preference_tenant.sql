-- ============================================================
-- Migration 032: notification preferences per clinic
-- The routes and createNotification() filter preferences by tenant_id and set updated_at, but
-- migration 013 created the table without them: every notification with an event_type failed
-- (reminder replies, e-mail confirmations...).
-- ============================================================

SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_notification_preference' AND column_name = 'tenant_id');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_notification_preference ADD COLUMN tenant_id INT DEFAULT NULL AFTER user_id', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_notification_preference' AND column_name = 'updated_at');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_notification_preference ADD COLUMN updated_at DATETIME DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- One preference per user, clinic, channel and event (the new key also serves the user_id foreign key)
SET @idx_exists = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'rv_notification_preference' AND index_name = 'uk_user_tenant_channel_event');
SET @sql = IF(@idx_exists = 0, 'ALTER TABLE rv_notification_preference ADD UNIQUE KEY uk_user_tenant_channel_event (user_id, tenant_id, channel, event_type)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx_exists = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'rv_notification_preference' AND index_name = 'uk_user_channel_event');
SET @sql = IF(@idx_exists > 0, 'ALTER TABLE rv_notification_preference DROP INDEX uk_user_channel_event', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
