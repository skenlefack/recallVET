-- ============================================================
-- Migration 034: catalogue of billable services
-- Each clinic records its services (consultation, surgery, lab test, ...) once with a price and a VAT rate;
-- invoice lines are then picked from this catalogue or from the pharmacy products (rv_product).
-- Invoice lines keep their own copy of the description, price and rate, so editing the catalogue
-- never changes an invoice already issued.
-- ============================================================

CREATE TABLE IF NOT EXISTS rv_service_catalog (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  code VARCHAR(30) DEFAULT NULL,
  name VARCHAR(255) NOT NULL,
  category ENUM('consultation','vaccination','surgery','hospitalization','lab','imaging','care','other') NOT NULL DEFAULT 'other',
  unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  tax_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (tenant_id) REFERENCES rv_tenant(id) ON DELETE CASCADE,
  UNIQUE KEY uk_service_code (tenant_id, code),
  INDEX idx_service_tenant_active (tenant_id, is_active, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
