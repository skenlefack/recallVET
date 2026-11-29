-- Outgoing client reminders (vaccinations, appointments): one row per reminder stage.
-- The unique key makes the daily jobs idempotent (a stage is never sent twice),
-- and the row is matched when the client answers "OUI" by SMS.
CREATE TABLE IF NOT EXISTS rv_reminder_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  reminder_type ENUM('vaccination', 'appointment') NOT NULL,
  reference_id INT NOT NULL,
  stage VARCHAR(20) NOT NULL,
  party_id INT DEFAULT NULL,
  animal_id INT DEFAULT NULL,
  channel ENUM('sms', 'whatsapp', 'email', 'push') NOT NULL,
  recipient VARCHAR(255) DEFAULT NULL,
  message TEXT DEFAULT NULL,
  status ENUM('pending', 'sent', 'failed', 'skipped', 'confirmed') NOT NULL DEFAULT 'pending',
  provider_message_id VARCHAR(255) DEFAULT NULL,
  error VARCHAR(500) DEFAULT NULL,
  sent_at DATETIME DEFAULT NULL,
  confirmed_at DATETIME DEFAULT NULL,
  reply_text VARCHAR(500) DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_reminder_stage (reminder_type, reference_id, stage),
  INDEX idx_reminder_tenant (tenant_id, created_at),
  INDEX idx_reminder_recipient (recipient, sent_at),
  FOREIGN KEY (tenant_id) REFERENCES rv_tenant(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
