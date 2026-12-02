-- POC Module — Company Data Delivery
-- Roster is derived live from users (team = 'POC'), not stored separately.

CREATE TABLE IF NOT EXISTS poc_settings (
  user_id                 VARCHAR(64) PRIMARY KEY,
  frequency               ENUM('daily','weekly') NOT NULL DEFAULT 'daily',
  pending_frequency       ENUM('daily','weekly') NULL,
  pending_effective_date  DATE NULL,
  updated_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_poc_settings_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- UNIQUE on company_id enforces the "once delivered to any POC, retired for
-- good" rule at the database level — a company can never be inserted twice.
CREATE TABLE IF NOT EXISTS poc_company_deliveries (
  id              VARCHAR(64) PRIMARY KEY,
  company_id      VARCHAR(64) NOT NULL,
  poc_user_id     VARCHAR(64) NOT NULL,
  poc_user_name   VARCHAR(120) NOT NULL,
  run_date        DATE NOT NULL,
  source          VARCHAR(16) NOT NULL COMMENT 'new | old — which pool this pick came from',
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pcd_company (company_id),
  INDEX idx_pcd_poc (poc_user_id),
  CONSTRAINT fk_pcd_company FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS poc_email_logs (
  id              VARCHAR(64) PRIMARY KEY,
  poc_user_id     VARCHAR(64) NOT NULL,
  poc_user_name   VARCHAR(120) NOT NULL,
  poc_email       VARCHAR(160) NOT NULL,
  run_date        DATE NOT NULL,
  frequency       VARCHAR(16) NOT NULL,
  company_count   INT NOT NULL DEFAULT 0,
  status          ENUM('sent','failed') NOT NULL,
  error_message   TEXT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pel_poc (poc_user_id),
  INDEX idx_pel_run_date (run_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
