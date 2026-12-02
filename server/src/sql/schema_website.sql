-- Public website ingestion — the dev.tapmind.com marketing site's "Get
-- Started" inquiry form and "Publisher Yield Notes" newsletter sign-up POST
-- here (see docs/Website-Form-CRM-Integration-Plan-v3.docx for the full
-- plan). Both raw-capture tables are intentionally separate from
-- master_data (BA bulk-upload only) and from each other (a newsletter
-- signup is not a sales lead).

-- Every "Get Started" submission, verbatim, whether or not it successfully
-- became a Company/Contact/Lead — the permanent audit trail of what was
-- actually submitted.
CREATE TABLE IF NOT EXISTS website_inquiries (
  id                    VARCHAR(64) PRIMARY KEY,
  first_name            VARCHAR(120) NOT NULL,
  last_name             VARCHAR(120) NOT NULL,
  email                 VARCHAR(160) NOT NULL,
  company_name          VARCHAR(255) NOT NULL,
  country               VARCHAR(80) NULL,
  mediation_platform    VARCHAR(120) NULL,
  monthly_ad_requests   VARCHAR(64) NULL,
  integration_path      VARCHAR(64) NULL,
  message               TEXT NULL,
  source                VARCHAR(100) NULL,
  hear_about_us         VARCHAR(120) NULL,
  ip_address            VARCHAR(64) NULL,
  status                VARCHAR(32) NOT NULL DEFAULT 'processed',
  error_message         VARCHAR(255) NULL,
  company_id            VARCHAR(64) NULL,
  contact_id            VARCHAR(64) NULL,
  lead_id               VARCHAR(64) NULL,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_wi_email (email),
  INDEX idx_wi_status (status),
  INDEX idx_wi_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Email sign-ups from the site's two newsletter forms — "Publisher Yield
-- Notes" (the footer popup) and "Newsletter" (a separate sign-up
-- elsewhere on the site). `type` distinguishes which one a submission came
-- from. Deduping is on (email, type) in application code (see
-- websiteIngestService.js), not a DB-level UNIQUE constraint — the same
-- email address legitimately appears once per type if someone subscribes
-- to both.
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id              VARCHAR(64) PRIMARY KEY,
  email           VARCHAR(160) NOT NULL,
  name            VARCHAR(120) NULL,
  type            VARCHAR(64) NOT NULL DEFAULT 'Newsletter',
  source          VARCHAR(100) NULL,
  ip_address      VARCHAR(64) NULL,
  status          VARCHAR(32) NOT NULL DEFAULT 'subscribed',
  contact_id      VARCHAR(64) NULL,
  subscribed_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  unsubscribed_at DATETIME NULL,
  INDEX idx_newsletter_email (email),
  INDEX idx_newsletter_status (status),
  INDEX idx_newsletter_type (type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- "Refer a Publisher" form submissions — an existing partner referring a new
-- publisher to TapMind. Raw capture only, by design (unlike website_inquiries
-- above, this does NOT auto-create a Company/Contact/Lead) — Admin reviews
-- these and converts the promising ones manually.
CREATE TABLE IF NOT EXISTS publisher_referrals (
  id                    VARCHAR(64) PRIMARY KEY,
  referrer_first_name   VARCHAR(120) NOT NULL,
  referrer_last_name    VARCHAR(120) NOT NULL,
  referrer_email        VARCHAR(160) NOT NULL,
  message               TEXT NULL,
  publisher_name        VARCHAR(255) NOT NULL,
  publisher_email       VARCHAR(160) NOT NULL,
  website_url           VARCHAR(255) NOT NULL,
  publisher_type        VARCHAR(64) NOT NULL,
  source                VARCHAR(100) NULL,
  ip_address            VARCHAR(64) NULL,
  status                VARCHAR(32) NOT NULL DEFAULT 'received',
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pr_referrer_email (referrer_email),
  INDEX idx_pr_publisher_email (publisher_email),
  INDEX idx_pr_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
