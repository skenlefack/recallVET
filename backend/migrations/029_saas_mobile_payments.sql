-- ============================================================
-- Migration 029: subscription payments through the platform payment connectors (NOKASH)
-- A SaaS invoice records the plan and cycle it pays for; the payment transaction points to it.
-- ============================================================

-- ---- rv_saas_invoice: plan and cycle being paid ----
SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_saas_invoice' AND column_name = 'plan_id');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_saas_invoice ADD COLUMN plan_id INT DEFAULT NULL AFTER subscription_id', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_saas_invoice' AND column_name = 'billing_cycle');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_saas_invoice ADD COLUMN billing_cycle ENUM(''monthly'',''yearly'') DEFAULT NULL AFTER plan_id', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---- rv_payment_transaction: link to the SaaS invoice it pays ----
SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_payment_transaction' AND column_name = 'saas_invoice_id');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_payment_transaction ADD COLUMN saas_invoice_id INT DEFAULT NULL AFTER invoice_id, ADD INDEX idx_payment_tx_saas (saas_invoice_id)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---- rv_subscription: period end already announced by the renewal reminder ----
SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_subscription' AND column_name = 'renewal_reminded_for');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_subscription ADD COLUMN renewal_reminded_for DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
