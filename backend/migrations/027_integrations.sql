-- Configurable third-party connectors (payment aggregators, SMS gateways).
-- tenant_id NULL = platform-wide connector managed by the superadmin (e.g. the default SMS gateway);
-- a tenant connector always takes precedence over the platform one for that tenant.
-- Secrets (API keys, passwords) are stored AES-256-GCM encrypted in `secrets`, never returned by the API.
CREATE TABLE IF NOT EXISTS rv_integration (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT DEFAULT NULL,
  category ENUM('payment', 'sms') NOT NULL,
  provider VARCHAR(50) NOT NULL,
  name VARCHAR(150) NOT NULL,
  environment ENUM('sandbox', 'live') NOT NULL DEFAULT 'sandbox',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  settings JSON DEFAULT NULL,
  secrets TEXT DEFAULT NULL,
  connector JSON DEFAULT NULL,
  webhook_token VARCHAR(64) NOT NULL,
  last_test_at DATETIME DEFAULT NULL,
  last_test_status ENUM('success', 'failed') DEFAULT NULL,
  last_test_message VARCHAR(500) DEFAULT NULL,
  created_by INT DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_integration_webhook (webhook_token),
  INDEX idx_integration_scope (tenant_id, category, is_active),
  FOREIGN KEY (tenant_id) REFERENCES rv_tenant(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per payment request sent to an aggregator (Mobile Money push, hosted checkout...).
-- `reference` is ours and unique; the aggregator's id goes to provider_reference.
-- A transaction becomes final exactly once (success/failed/cancelled/expired); on success the
-- matching rv_payment row is created in the same database transaction (payment_id).
CREATE TABLE IF NOT EXISTS rv_payment_transaction (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  integration_id INT DEFAULT NULL,
  invoice_id INT DEFAULT NULL,
  is_test TINYINT(1) NOT NULL DEFAULT 0,
  reference VARCHAR(64) NOT NULL,
  request_id CHAR(36) NOT NULL,
  provider_reference VARCHAR(191) DEFAULT NULL,
  amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(3) NOT NULL,
  phone VARCHAR(30) DEFAULT NULL,
  status ENUM('pending', 'success', 'failed', 'cancelled', 'expired') NOT NULL DEFAULT 'pending',
  provider_status VARCHAR(100) DEFAULT NULL,
  payment_url VARCHAR(1000) DEFAULT NULL,
  message VARCHAR(500) DEFAULT NULL,
  failure_reason VARCHAR(500) DEFAULT NULL,
  last_response TEXT DEFAULT NULL,
  payment_id INT DEFAULT NULL,
  check_count INT NOT NULL DEFAULT 0,
  last_checked_at DATETIME DEFAULT NULL,
  created_by INT DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  completed_at DATETIME DEFAULT NULL,
  UNIQUE KEY uk_payment_tx_reference (reference),
  INDEX idx_payment_tx_tenant (tenant_id, created_at),
  INDEX idx_payment_tx_invoice (invoice_id),
  INDEX idx_payment_tx_provider_ref (integration_id, provider_reference),
  INDEX idx_payment_tx_pending (status, created_at),
  FOREIGN KEY (tenant_id) REFERENCES rv_tenant(id) ON DELETE CASCADE,
  FOREIGN KEY (integration_id) REFERENCES rv_integration(id) ON DELETE SET NULL,
  FOREIGN KEY (invoice_id) REFERENCES rv_invoice(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
