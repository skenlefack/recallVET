-- ============================================================
-- Migration 035: countries and their settings
-- rv_country holds what depends on the country of a clinic: currency, VAT label and standard rate,
-- phone prefix, time zone, language, labels of the legal numbers printed on invoices, Mobile Money operators.
-- The superadmin edits them in the console; a new clinic takes its currency, time zone and VAT from its country.
-- default_tax_rate NULL = unknown (no VAT proposed): rates to be confirmed by the superadmin before use.
-- rv_tenant gains its own VAT rate (NULL = the country's) and its legal numbers (tax id, trade register).
-- ============================================================

CREATE TABLE IF NOT EXISTS rv_country (
  code CHAR(2) PRIMARY KEY,
  name_fr VARCHAR(100) NOT NULL,
  name_en VARCHAR(100) NOT NULL,
  currency CHAR(3) NOT NULL,
  tax_label VARCHAR(20) NOT NULL DEFAULT 'TVA',
  default_tax_rate DECIMAL(5,2) DEFAULT NULL,
  phone_prefix VARCHAR(6) NOT NULL,
  timezone VARCHAR(50) NOT NULL,
  default_language VARCHAR(5) NOT NULL DEFAULT 'fr',
  tax_id_label VARCHAR(50) DEFAULT NULL,
  business_register_label VARCHAR(50) DEFAULT NULL,
  mobile_money_operators VARCHAR(255) DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Standard VAT rates as known in 2026 (CEMAC, UEMOA and the main markets); NULL where it must be checked.
-- RCCM: trade register of the OHADA member states.
INSERT IGNORE INTO rv_country (code, name_fr, name_en, currency, default_tax_rate, phone_prefix, timezone, default_language, tax_id_label, business_register_label, mobile_money_operators) VALUES
('CM', 'Cameroun', 'Cameroon', 'XAF', 19.25, '+237', 'Africa/Douala', 'fr', 'NIU', 'RCCM', 'Orange Money, MTN Mobile Money'),
('GA', 'Gabon', 'Gabon', 'XAF', 18.00, '+241', 'Africa/Libreville', 'fr', 'NIF', 'RCCM', NULL),
('CG', 'Congo', 'Congo', 'XAF', 18.90, '+242', 'Africa/Brazzaville', 'fr', 'NIU', 'RCCM', NULL),
('TD', 'Tchad', 'Chad', 'XAF', 18.00, '+235', 'Africa/Ndjamena', 'fr', 'NIF', 'RCCM', NULL),
('CF', 'Centrafrique', 'Central African Republic', 'XAF', 19.00, '+236', 'Africa/Bangui', 'fr', 'NIF', 'RCCM', NULL),
('GQ', 'Guinée équatoriale', 'Equatorial Guinea', 'XAF', 15.00, '+240', 'Africa/Malabo', 'es', 'NIF', 'RCCM', NULL),
('SN', 'Sénégal', 'Senegal', 'XOF', 18.00, '+221', 'Africa/Dakar', 'fr', 'NINEA', 'RCCM', NULL),
('CI', 'Côte d''Ivoire', 'Côte d''Ivoire', 'XOF', 18.00, '+225', 'Africa/Abidjan', 'fr', 'Compte contribuable', 'RCCM', NULL),
('BF', 'Burkina Faso', 'Burkina Faso', 'XOF', 18.00, '+226', 'Africa/Ouagadougou', 'fr', 'IFU', 'RCCM', NULL),
('ML', 'Mali', 'Mali', 'XOF', 18.00, '+223', 'Africa/Bamako', 'fr', 'NIF', 'RCCM', NULL),
('NE', 'Niger', 'Niger', 'XOF', 19.00, '+227', 'Africa/Niamey', 'fr', 'NIF', 'RCCM', NULL),
('TG', 'Togo', 'Togo', 'XOF', 18.00, '+228', 'Africa/Lome', 'fr', 'NIF', 'RCCM', NULL),
('BJ', 'Bénin', 'Benin', 'XOF', 18.00, '+229', 'Africa/Porto-Novo', 'fr', 'IFU', 'RCCM', NULL),
('GW', 'Guinée-Bissau', 'Guinea-Bissau', 'XOF', NULL, '+245', 'Africa/Bissau', 'pt', 'NIF', 'RCCM', NULL),
('GN', 'Guinée', 'Guinea', 'GNF', 18.00, '+224', 'Africa/Conakry', 'fr', 'NIF', 'RCCM', NULL),
('CD', 'RD Congo', 'DR Congo', 'CDF', 16.00, '+243', 'Africa/Kinshasa', 'fr', 'NIF', 'RCCM', NULL),
('KM', 'Comores', 'Comoros', 'KMF', 10.00, '+269', 'Indian/Comoro', 'fr', 'NIF', 'RCCM', NULL),
('BI', 'Burundi', 'Burundi', 'BIF', 18.00, '+257', 'Africa/Bujumbura', 'fr', 'NIF', NULL, NULL),
('RW', 'Rwanda', 'Rwanda', 'RWF', 18.00, '+250', 'Africa/Kigali', 'en', 'TIN', NULL, NULL),
('DJ', 'Djibouti', 'Djibouti', 'DJF', 10.00, '+253', 'Africa/Djibouti', 'fr', 'NIF', NULL, NULL),
('MG', 'Madagascar', 'Madagascar', 'MGA', 20.00, '+261', 'Indian/Antananarivo', 'fr', 'NIF', NULL, NULL),
('MA', 'Maroc', 'Morocco', 'MAD', 20.00, '+212', 'Africa/Casablanca', 'fr', 'ICE', NULL, NULL),
('DZ', 'Algérie', 'Algeria', 'DZD', 19.00, '+213', 'Africa/Algiers', 'ar', 'NIF', NULL, NULL),
('TN', 'Tunisie', 'Tunisia', 'TND', 19.00, '+216', 'Africa/Tunis', 'fr', 'Matricule fiscal', NULL, NULL),
('MR', 'Mauritanie', 'Mauritania', 'MRU', 16.00, '+222', 'Africa/Nouakchott', 'ar', 'NIF', NULL, NULL),
('EG', 'Égypte', 'Egypt', 'EGP', 14.00, '+20', 'Africa/Cairo', 'ar', NULL, NULL, NULL),
('LY', 'Libye', 'Libya', 'LYD', NULL, '+218', 'Africa/Tripoli', 'ar', NULL, NULL, NULL),
('SD', 'Soudan', 'Sudan', 'SDG', 17.00, '+249', 'Africa/Khartoum', 'ar', NULL, NULL, NULL),
('SS', 'Soudan du Sud', 'South Sudan', 'SSP', NULL, '+211', 'Africa/Juba', 'en', NULL, NULL, NULL),
('NG', 'Nigeria', 'Nigeria', 'NGN', 7.50, '+234', 'Africa/Lagos', 'en', 'TIN', NULL, NULL),
('GH', 'Ghana', 'Ghana', 'GHS', 15.00, '+233', 'Africa/Accra', 'en', 'TIN', NULL, NULL),
('GM', 'Gambie', 'Gambia', 'GMD', 15.00, '+220', 'Africa/Banjul', 'en', 'TIN', NULL, NULL),
('SL', 'Sierra Leone', 'Sierra Leone', 'SLE', 15.00, '+232', 'Africa/Freetown', 'en', 'TIN', NULL, NULL),
('LR', 'Liberia', 'Liberia', 'LRD', NULL, '+231', 'Africa/Monrovia', 'en', 'TIN', NULL, NULL),
('CV', 'Cap-Vert', 'Cape Verde', 'CVE', 15.00, '+238', 'Atlantic/Cape_Verde', 'pt', 'NIF', NULL, NULL),
('ST', 'Sao Tomé-et-Principe', 'São Tomé and Príncipe', 'STN', NULL, '+239', 'Africa/Sao_Tome', 'pt', 'NIF', NULL, NULL),
('AO', 'Angola', 'Angola', 'AOA', 14.00, '+244', 'Africa/Luanda', 'pt', 'NIF', NULL, NULL),
('MZ', 'Mozambique', 'Mozambique', 'MZN', 16.00, '+258', 'Africa/Maputo', 'pt', 'NUIT', NULL, NULL),
('KE', 'Kenya', 'Kenya', 'KES', 16.00, '+254', 'Africa/Nairobi', 'en', 'KRA PIN', NULL, NULL),
('UG', 'Ouganda', 'Uganda', 'UGX', 18.00, '+256', 'Africa/Kampala', 'en', 'TIN', NULL, NULL),
('TZ', 'Tanzanie', 'Tanzania', 'TZS', 18.00, '+255', 'Africa/Dar_es_Salaam', 'sw', 'TIN', NULL, NULL),
('ET', 'Éthiopie', 'Ethiopia', 'ETB', 15.00, '+251', 'Africa/Addis_Ababa', 'en', 'TIN', NULL, NULL),
('ER', 'Érythrée', 'Eritrea', 'ERN', NULL, '+291', 'Africa/Asmara', 'en', NULL, NULL, NULL),
('SO', 'Somalie', 'Somalia', 'SOS', NULL, '+252', 'Africa/Mogadishu', 'en', NULL, NULL, NULL),
('ZA', 'Afrique du Sud', 'South Africa', 'ZAR', 15.00, '+27', 'Africa/Johannesburg', 'en', 'VAT number', NULL, NULL),
('NA', 'Namibie', 'Namibia', 'NAD', 15.00, '+264', 'Africa/Windhoek', 'en', 'TIN', NULL, NULL),
('BW', 'Botswana', 'Botswana', 'BWP', 14.00, '+267', 'Africa/Gaborone', 'en', 'TIN', NULL, NULL),
('LS', 'Lesotho', 'Lesotho', 'LSL', 15.00, '+266', 'Africa/Maseru', 'en', 'TIN', NULL, NULL),
('SZ', 'Eswatini', 'Eswatini', 'SZL', 15.00, '+268', 'Africa/Mbabane', 'en', 'TIN', NULL, NULL),
('ZM', 'Zambie', 'Zambia', 'ZMW', 16.00, '+260', 'Africa/Lusaka', 'en', 'TPIN', NULL, NULL),
('ZW', 'Zimbabwe', 'Zimbabwe', 'USD', NULL, '+263', 'Africa/Harare', 'en', 'BP number', NULL, NULL),
('MW', 'Malawi', 'Malawi', 'MWK', 16.50, '+265', 'Africa/Blantyre', 'en', 'TPIN', NULL, NULL),
('MU', 'Maurice', 'Mauritius', 'MUR', 15.00, '+230', 'Indian/Mauritius', 'en', 'TAN', NULL, NULL),
('SC', 'Seychelles', 'Seychelles', 'SCR', 15.00, '+248', 'Indian/Mahe', 'en', 'TIN', NULL, NULL);

-- The clinic's own VAT rate (NULL = its country's) and legal numbers printed on invoices
SET @col_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'rv_tenant' AND column_name = 'default_tax_rate');
SET @sql = IF(@col_exists = 0, 'ALTER TABLE rv_tenant ADD COLUMN default_tax_rate DECIMAL(5,2) DEFAULT NULL AFTER default_currency, ADD COLUMN tax_id VARCHAR(50) DEFAULT NULL AFTER default_tax_rate, ADD COLUMN business_register VARCHAR(50) DEFAULT NULL AFTER tax_id', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
