-- ============================================================
-- Migration 036: role matrix adjusted by each clinic
-- The default matrix is in the code (middleware/permissions.js); a clinic's choices that differ
-- from it are stored here, one row per (role, permission). No row = the default applies.
-- ============================================================

CREATE TABLE IF NOT EXISTS rv_role_permission (
  tenant_id INT NOT NULL,
  role VARCHAR(30) NOT NULL,
  permission VARCHAR(50) NOT NULL,
  allowed TINYINT(1) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, role, permission),
  FOREIGN KEY (tenant_id) REFERENCES rv_tenant(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
