-- ============================================================
-- Migration 030: remaining credit reported by SMS gateways (MboaSMS returns it with every send)
-- low_balance_alerted_at is set when the low-credit e-mail went out, cleared once credit is topped up.
-- ============================================================

SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_integration' AND column_name = 'balance');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_integration ADD COLUMN balance DECIMAL(14,2) DEFAULT NULL AFTER last_test_message, ADD COLUMN balance_at DATETIME DEFAULT NULL AFTER balance, ADD COLUMN low_balance_alerted_at DATETIME DEFAULT NULL AFTER balance_at', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
