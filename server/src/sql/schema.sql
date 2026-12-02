-- TapMind CRM Phase 2 — MySQL schema
-- Master Data = Leads (BA cols A–AA). All pipeline actions write back to leads / activity.

CREATE TABLE IF NOT EXISTS roles (
  id            VARCHAR(64) PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  description   TEXT,
  is_system     TINYINT(1) NOT NULL DEFAULT 0,
  status        ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  privileges    JSON NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id            VARCHAR(64) PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id       VARCHAR(64) NOT NULL,
  team          VARCHAR(32) NOT NULL,
  sub_team      VARCHAR(64) NULL COMMENT 'e.g. Outreach-T1, Outreach-T2, SD1',
  title         VARCHAR(80) NOT NULL,
  is_root       TINYINT(1) NOT NULL DEFAULT 0,
  is_super      TINYINT(1) NOT NULL DEFAULT 0,
  is_team_lead  TINYINT(1) NOT NULL DEFAULT 0,
  status        ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  avatar_color  VARCHAR(16) NULL,
  must_reset_password  TINYINT(1) NOT NULL DEFAULT 0,
  reset_token          VARCHAR(128) NULL,
  reset_token_expires  DATETIME NULL,
  totp_secret          TEXT NULL COMMENT 'AES-256-GCM encrypted, never returned to the client',
  totp_enabled         TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'enforcement toggle — Root/Super can flip this off without deleting the secret',
  totp_setup_completed TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'true once the user has ever verified their first OTP — distinguishes a real admin-disable from a never-finished setup',
  totp_backup_codes    JSON NULL COMMENT 'array of bcrypt hashes, one consumed per recovery login',
  active_session_id    VARCHAR(64) NULL COMMENT 'current valid session — every JWT embeds one, and authRequired rejects any token whose sessionId does not match this, enforcing a single active session per user across devices',
  failed_login_attempts TINYINT NOT NULL DEFAULT 0 COMMENT 'shared counter across password + every 2FA/backup-code step, reset on any success',
  lockout_until        DATETIME NULL COMMENT 'login blocked until this time once failed_login_attempts hits the threshold',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Master Data / Leads (BA upload A–AA + pipeline enrichment)
CREATE TABLE IF NOT EXISTS leads (
  id                        VARCHAR(64) PRIMARY KEY,
  -- BA Inputs (A–AA)
  date_of_lead_provided     DATE NULL,
  lead_assigned_by          VARCHAR(120) NULL,
  provided_to               VARCHAR(120) NULL,
  seller_name               VARCHAR(255) NOT NULL,
  inventory_type            VARCHAR(64) NULL,
  domain_bundle_id          VARCHAR(255) NULL,
  app_name                  VARCHAR(255) NULL,
  app_website               VARCHAR(512) NULL,
  ads_txt_url               VARCHAR(512) NULL,
  developer_company_url     VARCHAR(512) NULL,
  publisher_country         VARCHAR(80) NULL,
  dau                       VARCHAR(64) NULL,
  last_30_days_downloads    VARCHAR(64) NULL,
  mediation                 VARCHAR(120) NULL,
  sdk                       VARCHAR(120) NULL,
  adapter                   VARCHAR(120) NULL,
  top_3_countries           VARCHAR(255) NULL,
  in_app_purchase           VARCHAR(16) NULL,
  contains_ads              VARCHAR(16) NULL,
  category                  VARCHAR(120) NULL,
  active_status             VARCHAR(64) NULL,
  installs                  VARCHAR(64) NULL,
  tier                      VARCHAR(32) NULL,
  rating                    VARCHAR(32) NULL,
  reviews                   VARCHAR(64) NULL,
  content_rating            VARCHAR(64) NULL,
  using_gam                 VARCHAR(32) NULL,
  -- Pipeline
  status                    VARCHAR(64) NOT NULL DEFAULT 'Lead - Assigned',
  bd_function               VARCHAR(32) NULL COMMENT 'Outreach | Calling',
  outreach_engagement       VARCHAR(64) NULL,
  final_status              VARCHAR(64) NULL,
  comment                   TEXT NULL,
  -- Website "Get Started" form qualification questions (see schema_website.sql)
  current_mediation_platform VARCHAR(120) NULL,
  monthly_ad_requests        VARCHAR(64) NULL,
  preferred_integration_path VARCHAR(64) NULL,
  -- Ownership / assignment
  created_by_id             VARCHAR(64) NULL,
  created_by_name           VARCHAR(120) NULL,
  assigned_to_id            VARCHAR(64) NULL,
  assigned_to_name          VARCHAR(120) NULL,
  assigned_team             VARCHAR(32) NULL,
  assigned_by_id            VARCHAR(64) NULL,
  assigned_by_name          VARCHAR(120) NULL,
  poc_user_id               VARCHAR(64) NULL,
  poc_user_name             VARCHAR(120) NULL,
  outreach_user_id          VARCHAR(64) NULL,
  outreach_user_name        VARCHAR(120) NULL,
  calling_user_id           VARCHAR(64) NULL,
  calling_user_name         VARCHAR(120) NULL,
  sdm_user_id               VARCHAR(64) NULL,
  sdm_user_name             VARCHAR(120) NULL,
  sda_user_id               VARCHAR(64) NULL,
  sda_user_name             VARCHAR(120) NULL,
  distributed_at            DATETIME NULL,
  sourced_at                DATETIME NULL,
  upload_batch_id           VARCHAR(64) NULL,
  lead_source               VARCHAR(64) NULL,
  created_at                DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_leads_status (status),
  INDEX idx_leads_poc (poc_user_id),
  INDEX idx_leads_assigned (assigned_to_id),
  INDEX idx_leads_date (date_of_lead_provided),
  INDEX idx_leads_batch (upload_batch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS lead_notes (
  id                VARCHAR(64) PRIMARY KEY,
  lead_id           VARCHAR(64) NOT NULL,
  body              TEXT NOT NULL,
  created_by_id     VARCHAR(64) NOT NULL,
  created_by_name   VARCHAR(120) NOT NULL,
  created_by_team   VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_lead_notes_lead (lead_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS meeting_notes (
  id                VARCHAR(64) PRIMARY KEY,
  meeting_id        VARCHAR(64) NOT NULL,
  body              TEXT NOT NULL,
  created_by_id     VARCHAR(64) NOT NULL,
  created_by_name   VARCHAR(120) NOT NULL,
  created_by_team   VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_meeting_notes_meeting (meeting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per assignee on a meeting — replaces the old single
-- assigned_to_id/name column pair with proper multi-user assignment.
-- meetings.assigned_to_id/name/team are kept in sync with the FIRST
-- assignee for backward-compatible display in older list/filter code.
CREATE TABLE IF NOT EXISTS meeting_assignees (
  id            VARCHAR(64) PRIMARY KEY,
  meeting_id    VARCHAR(64) NOT NULL,
  user_id       VARCHAR(64) NOT NULL,
  user_name     VARCHAR(120) NOT NULL,
  user_team     VARCHAR(32) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_meeting_assignee (meeting_id, user_id),
  INDEX idx_meeting_assignees_meeting (meeting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS upload_batches (
  id            VARCHAR(64) PRIMARY KEY,
  uploaded_by_id VARCHAR(64) NOT NULL,
  uploaded_by_name VARCHAR(120) NOT NULL,
  file_name     VARCHAR(255) NULL,
  total_rows    INT NOT NULL DEFAULT 0,
  success_rows  INT NOT NULL DEFAULT 0,
  failed_rows   INT NOT NULL DEFAULT 0,
  errors_json   JSON NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS contacts (
  id                VARCHAR(64) PRIMARY KEY,
  lead_id           VARCHAR(64) NULL,
  account_id        VARCHAR(64) NULL,
  first_name        VARCHAR(120) NOT NULL,
  last_name         VARCHAR(120) NULL,
  designation       VARCHAR(120) NOT NULL,
  email             VARCHAR(160) NOT NULL,
  linkedin_id       VARCHAR(512) NOT NULL,
  contact_no        VARCHAR(64) NOT NULL,
  poc_country       VARCHAR(80) NOT NULL,
  country_code      VARCHAR(16) NOT NULL,
  social_link       VARCHAR(512) NULL,
  contact_category  ENUM('Qualified','Generic') NOT NULL,
  status            VARCHAR(32) NOT NULL DEFAULT 'Active',
  seniority         VARCHAR(64) NULL,
  department        VARCHAR(64) NULL,
  created_by_id     VARCHAR(64) NULL,
  created_by_name   VARCHAR(120) NULL,
  assigned_to_id    VARCHAR(64) NULL,
  assigned_to_name  VARCHAR(120) NULL,
  assigned_team     VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_contacts_lead (lead_id),
  CONSTRAINT fk_contacts_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS accounts (
  id                VARCHAR(64) PRIMARY KEY,
  lead_id           VARCHAR(64) NULL,
  account_name      VARCHAR(255) NOT NULL,
  legal_name        VARCHAR(255) NULL,
  account_type      VARCHAR(80) NULL,
  status            ENUM('In Discussion','Gone cold','Live (Closed Won)','Lost') NOT NULL DEFAULT 'In Discussion',
  lost_reason       TEXT NULL,
  country           VARCHAR(80) NULL,
  website           VARCHAR(512) NULL,
  primary_contact_id VARCHAR(64) NULL,
  account_owner     VARCHAR(120) NULL,
  account_owner_id  VARCHAR(64) NULL,
  source            VARCHAR(64) NULL COMMENT 'from_lead | direct',
  notes             TEXT NULL,
  created_by_id     VARCHAR(64) NULL,
  created_by_name   VARCHAR(120) NULL,
  assigned_to_id    VARCHAR(64) NULL,
  assigned_to_name  VARCHAR(120) NULL,
  assigned_team     VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_accounts_lead (lead_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS deals (
  id                VARCHAR(64) PRIMARY KEY,
  account_id        VARCHAR(64) NOT NULL,
  lead_id           VARCHAR(64) NULL,
  account_name      VARCHAR(255) NULL,
  deal_name         VARCHAR(255) NOT NULL,
  primary_contact_id VARCHAR(64) NULL,
  deal_owner_id     VARCHAR(64) NULL,
  deal_owner_name   VARCHAR(120) NULL,
  stage             VARCHAR(64) NOT NULL DEFAULT 'Lead - Assigned',
  deal_type         VARCHAR(64) NULL,
  tapmind_solution  VARCHAR(64) NULL,
  current_mrr       VARCHAR(64) NULL,
  notes             TEXT NULL,
  created_by_id     VARCHAR(64) NULL,
  created_by_name   VARCHAR(120) NULL,
  assigned_to_id    VARCHAR(64) NULL,
  assigned_to_name  VARCHAR(120) NULL,
  assigned_team     VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_deals_account (account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS meetings (
  id                VARCHAR(64) PRIMARY KEY,
  title             VARCHAR(255) NOT NULL,
  lead_id           VARCHAR(64) NULL,
  account_id        VARCHAR(64) NULL,
  contact_id        VARCHAR(64) NULL,
  deal_id           VARCHAR(64) NULL,
  meeting_type      VARCHAR(64) NULL COMMENT 'Purpose of meeting',
  meeting_variant   VARCHAR(32) NULL COMMENT 'Meeting Link | F2F | Calling',
  meeting_link      TEXT NULL,
  client_poc_details TEXT NULL,
  context           TEXT NULL,
  email_history     TEXT NULL,
  notes             TEXT NULL,
  status            VARCHAR(32) NOT NULL DEFAULT 'Scheduled',
  date_time         DATETIME NULL,
  follow_up_date    DATE NULL,
  owner_id          VARCHAR(64) NULL,
  owner_name        VARCHAR(120) NULL,
  created_by_id     VARCHAR(64) NULL,
  created_by_name   VARCHAR(120) NULL,
  assigned_to_id    VARCHAR(64) NULL,
  assigned_to_name  VARCHAR(120) NULL,
  assigned_team     VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_meetings_lead (lead_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS insertion_orders (
  id                    VARCHAR(64) PRIMARY KEY,
  deal_id               VARCHAR(64) NOT NULL,
  account_id            VARCHAR(64) NULL,
  version               VARCHAR(32) NULL,
  status                ENUM(
                          'IO Internal Sent','IO Internal Approved','IO Internal Signed',
                          'IO External Sent','IO External Approved','IO External Signed',
                          'IO Stored'
                        ) NOT NULL DEFAULT 'IO Internal Sent',
  effective_date        DATETIME NULL,
  primary_contact_id    VARCHAR(64) NULL,
  billing_contact_id    VARCHAR(64) NULL,
  offered_solution      VARCHAR(64) NULL,
  inventory_type        VARCHAR(64) NULL,
  product_ad_format     VARCHAR(120) NULL,
  publisher_properties  VARCHAR(255) NULL,
  deal_type             VARCHAR(32) NULL,
  flight_start_date     DATE NULL,
  flight_end_date       DATE NULL,
  geography             VARCHAR(120) NULL,
  payment_terms         VARCHAR(64) NULL,
  payment_threshold     VARCHAR(64) NULL,
  tax_id                VARCHAR(64) NULL,
  generated_by          VARCHAR(120) NULL,
  created_by_id         VARCHAR(64) NULL,
  created_by_name       VARCHAR(120) NULL,
  assigned_to_id        VARCHAR(64) NULL,
  assigned_to_name      VARCHAR(120) NULL,
  assigned_team         VARCHAR(32) NULL,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS live_accounts (
  id                VARCHAR(64) PRIMARY KEY,
  account_id        VARCHAR(64) NOT NULL,
  deal_id           VARCHAR(64) NULL,
  account_name      VARCHAR(255) NULL,
  status            VARCHAR(32) NOT NULL DEFAULT 'Active',
  live_date         DATE NULL,
  account_manager   VARCHAR(120) NULL,
  current_mrr       VARCHAR(64) NULL,
  renewal_date      DATE NULL,
  onboarding_stage  VARCHAR(64) NULL,
  notes             TEXT NULL,
  created_by_id     VARCHAR(64) NULL,
  created_by_name   VARCHAR(120) NULL,
  assigned_to_id    VARCHAR(64) NULL,
  assigned_to_name  VARCHAR(120) NULL,
  assigned_team     VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS email_threads (
  id                VARCHAR(64) PRIMARY KEY,
  deal_id           VARCHAR(64) NULL,
  account_id        VARCHAR(64) NULL,
  lead_id           VARCHAR(64) NULL,
  subject           VARCHAR(512) NULL,
  direction         ENUM('outbound','inbound') NOT NULL,
  to_email          VARCHAR(160) NULL,
  body              TEXT NULL,
  from_name         VARCHAR(120) NULL,
  from_user_id      VARCHAR(64) NULL,
  from_team         VARCHAR(32) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS activities (
  id                VARCHAR(64) PRIMARY KEY,
  module            VARCHAR(64) NOT NULL,
  record_id         VARCHAR(64) NOT NULL,
  record_label      VARCHAR(255) NULL,
  action            VARCHAR(64) NOT NULL,
  detail            TEXT NULL,
  actor             VARCHAR(120) NULL,
  actor_id          VARCHAR(64) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_act_record (module, record_id),
  INDEX idx_act_actor (actor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS distribution_logs (
  id                VARCHAR(64) PRIMARY KEY,
  run_date          DATE NOT NULL,
  poc_user_id       VARCHAR(64) NOT NULL,
  poc_user_name     VARCHAR(120) NOT NULL,
  quota             INT NOT NULL,
  assigned_count    INT NOT NULL DEFAULT 0,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dist_day_user (run_date, poc_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
