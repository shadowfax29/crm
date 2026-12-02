-- Strategies: saved filter presets with a daily/weekly download cycle.
-- Creating a strategy only saves the filter+frequency definition; the actual
-- company selection + CSV happens when the Download button in the table is
-- used, gated by the daily/weekly cycle rules in strategyController.js.

CREATE TABLE IF NOT EXISTS strategies (
  id                  VARCHAR(64) PRIMARY KEY,
  name                VARCHAR(255) NOT NULL,
  filters_json        JSON NULL,
  frequency           ENUM('daily','weekly') NOT NULL DEFAULT 'daily',
  last_download_date  DATE NULL,
  cycle_monday        DATE NULL,
  company_ids_json    JSON NOT NULL,
  company_count       INT NOT NULL DEFAULT 0,
  export_payload      JSON NOT NULL,
  exported_by_id      VARCHAR(64) NOT NULL,
  exported_by_name    VARCHAR(120) NOT NULL,
  exported_by_team    VARCHAR(32) NULL,
  updated_by_id       VARCHAR(64) NULL,
  updated_by_name     VARCHAR(120) NULL,
  file_name           VARCHAR(255) NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_strategies_user (exported_by_id),
  INDEX idx_strategies_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Once a company is pulled into one user's Strategy download, it's held for
-- that user for 14 days — it stops matching/downloading for anyone else's
-- strategy until the claim expires. Expiry is checked live (expires_at > NOW())
-- rather than cleaned up on a schedule, so no cron job is needed.
CREATE TABLE IF NOT EXISTS strategy_company_claims (
  id              VARCHAR(64) PRIMARY KEY,
  company_id      VARCHAR(64) NOT NULL,
  strategy_id     VARCHAR(64) NULL,
  claimed_by_id   VARCHAR(64) NOT NULL,
  claimed_by_name VARCHAR(120) NULL,
  action          VARCHAR(255) NULL COMMENT 'What the user said they''d do with this data — required at download time',
  claimed_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at      DATETIME NOT NULL,
  INDEX idx_claims_company (company_id),
  INDEX idx_claims_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
