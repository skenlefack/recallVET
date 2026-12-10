-- ============================================================
-- Migration 037: archived animals
-- An animal registered by mistake, or no longer followed by the clinic, is archived rather than
-- deleted: its medical history stays, it leaves the lists and receives no more reminders.
-- ============================================================

SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_animal' AND column_name = 'archived_at');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_animal ADD COLUMN archived_at DATETIME DEFAULT NULL AFTER notes, ADD INDEX idx_rv_animal_archived (tenant_id, archived_at)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
