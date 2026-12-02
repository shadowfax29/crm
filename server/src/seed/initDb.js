import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import dotenv from 'dotenv'
import mysql from 'mysql2/promise'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

async function main() {
  const host = process.env.DB_HOST || '127.0.0.1'
  const port = Number(process.env.DB_PORT || 3306)
  const user = process.env.DB_USER || 'root'
  const password = process.env.DB_PASSWORD || ''
  const dbName = process.env.DB_NAME || 'tapmind_crm'

  const conn = await mysql.createConnection({ host, port, user, password, multipleStatements: true })
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await conn.query(`USE \`${dbName}\``)

  const base = fs.readFileSync(path.resolve(__dirname, '../sql/schema.sql'), 'utf8')
  await conn.query(base)

  const extra = fs.readFileSync(path.resolve(__dirname, '../sql/schema_companies.sql'), 'utf8')
  await conn.query(extra)

  const strategies = fs.readFileSync(path.resolve(__dirname, '../sql/schema_strategies.sql'), 'utf8')
  await conn.query(strategies)

  const poc = fs.readFileSync(path.resolve(__dirname, '../sql/schema_poc.sql'), 'utf8')
  await conn.query(poc)

  const teams = fs.readFileSync(path.resolve(__dirname, '../sql/schema_teams.sql'), 'utf8')
  await conn.query(teams)

  const website = fs.readFileSync(path.resolve(__dirname, '../sql/schema_website.sql'), 'utf8')
  await conn.query(website)

  // Align contacts / leads / accounts / deals with Company-first flow
  const alters = [
    `ALTER TABLE contacts MODIFY lead_id VARCHAR(64) NULL`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL`,
    `ALTER TABLE leads ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL`,
    `ALTER TABLE leads ADD COLUMN IF NOT EXISTS channel ENUM('Inbound','Outbound','Referral','Events') NULL`,
    `ALTER TABLE leads ADD COLUMN IF NOT EXISTS primary_contact_id VARCHAR(64) NULL`,
    `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL`,
    `ALTER TABLE deals ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL`,
    `ALTER TABLE deals MODIFY COLUMN stage VARCHAR(64) NOT NULL DEFAULT 'Lead - Assigned'`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS seniority VARCHAR(64) NULL`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS department VARCHAR(64) NULL`,
    `ALTER TABLE leads ADD COLUMN IF NOT EXISTS lead_source VARCHAR(64) NULL`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_super TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS must_reset_password TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(128) NULL`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires DATETIME NULL`,
    `ALTER TABLE companies ADD COLUMN IF NOT EXISTS app_type VARCHAR(32) NULL`,
    `ALTER TABLE companies ADD COLUMN IF NOT EXISTS gam_partner VARCHAR(128) NULL`,
    `ALTER TABLE master_data ADD COLUMN IF NOT EXISTS app_type VARCHAR(32) NULL`,
    `ALTER TABLE master_data ADD COLUMN IF NOT EXISTS gam_partner VARCHAR(128) NULL`,
    `ALTER TABLE master_data ADD COLUMN IF NOT EXISTS sdk_adapters VARCHAR(160) NULL`,
    `ALTER TABLE master_data DROP COLUMN sdk`,
    `ALTER TABLE master_data DROP COLUMN adapter`,
    `ALTER TABLE roles ADD COLUMN IF NOT EXISTS data_count_per_user INT NULL`,
    `ALTER TABLE strategies ADD COLUMN IF NOT EXISTS frequency ENUM('daily','weekly') NOT NULL DEFAULT 'daily'`,
    `ALTER TABLE strategies ADD COLUMN IF NOT EXISTS last_download_date DATE NULL`,
    `ALTER TABLE strategies ADD COLUMN IF NOT EXISTS cycle_monday DATE NULL`,
    `ALTER TABLE strategies ADD COLUMN IF NOT EXISTS updated_by_id VARCHAR(64) NULL`,
    `ALTER TABLE strategies ADD COLUMN IF NOT EXISTS updated_by_name VARCHAR(120) NULL`,
    `ALTER TABLE strategies ADD COLUMN IF NOT EXISTS updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`,
    `ALTER TABLE meetings ADD COLUMN IF NOT EXISTS meeting_type VARCHAR(64) NULL`,
    `ALTER TABLE meetings ADD COLUMN IF NOT EXISTS meeting_variant VARCHAR(32) NULL`,
    `ALTER TABLE meetings ADD COLUMN IF NOT EXISTS follow_up_date DATE NULL`,
    `ALTER TABLE meetings ADD COLUMN IF NOT EXISTS notes TEXT NULL`,
    `ALTER TABLE meetings MODIFY COLUMN meeting_link TEXT NULL`,
    `ALTER TABLE meetings ADD INDEX idx_meetings_lead (lead_id)`,
    `ALTER TABLE roles ADD COLUMN IF NOT EXISTS team VARCHAR(120) NULL`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT NULL`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_backup_codes JSON NULL`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_setup_completed TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_id VARCHAR(64) NULL`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts TINYINT NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS lockout_until DATETIME NULL`,
    // Live Accounts / Insertion Orders — migrating off localStorage; these
    // fields exist in the frontend forms already but weren't in the original
    // table definitions.
    `ALTER TABLE live_accounts ADD COLUMN IF NOT EXISTS renewal_date DATE NULL`,
    `ALTER TABLE live_accounts ADD COLUMN IF NOT EXISTS onboarding_stage VARCHAR(64) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS effective_date DATETIME NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS primary_contact_id VARCHAR(64) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS billing_contact_id VARCHAR(64) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS product_ad_format VARCHAR(120) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS publisher_properties VARCHAR(255) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS deal_type VARCHAR(32) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS flight_start_date DATE NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS flight_end_date DATE NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS geography VARCHAR(120) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS payment_terms VARCHAR(64) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS payment_threshold VARCHAR(64) NULL`,
    `ALTER TABLE insertion_orders ADD COLUMN IF NOT EXISTS tax_id VARCHAR(64) NULL`,
    `ALTER TABLE strategy_company_claims ADD COLUMN IF NOT EXISTS action VARCHAR(255) NULL`,
    // Facet/filter indexes for Company + Master Data at real scale (see
    // schema_companies.sql for the same set on a fresh install) — without
    // these, every list/facet query on these columns is a full-table scan,
    // which is what was timing out ("Failed to fetch") once these tables
    // grew into the hundreds of thousands of rows.
    `ALTER TABLE companies ADD INDEX IF NOT EXISTS idx_companies_inventory_type (inventory_type)`,
    `ALTER TABLE companies ADD INDEX IF NOT EXISTS idx_companies_app_type (app_type)`,
    `ALTER TABLE companies ADD INDEX IF NOT EXISTS idx_companies_country (publisher_country)`,
    `ALTER TABLE companies ADD INDEX IF NOT EXISTS idx_companies_category (category)`,
    `ALTER TABLE companies ADD INDEX IF NOT EXISTS idx_companies_tier (tier)`,
    `ALTER TABLE companies ADD INDEX IF NOT EXISTS idx_companies_gam_partner (gam_partner)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_inventory_type (inventory_type)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_app_type (app_type)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_country (publisher_country)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_tier (tier)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_mediation (mediation)`,
    // Remaining Master Data filter columns that weren't indexed yet — every
    // one of these backs an exact-match (IN) or facet DISTINCT query (see
    // MASTER_DATA_FILTERS/COMPANY_MD_FILTERS in masterController.js). URL-ish
    // columns use a 191-char prefix (safe under utf8mb4's 767-byte old-format
    // index limit on any MySQL/MariaDB version, not just ones with
    // innodb_large_prefix on) since they're filtered by exact value, not
    // range, so a prefix index still serves the IN lookup.
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_gam_partner (gam_partner)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_category (category)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_active_status (active_status)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_in_app_purchase (in_app_purchase)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_contains_ads (contains_ads)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_using_gam (using_gam)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_lead_assigned_by (lead_assigned_by)`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_app_name (app_name(191))`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_domain_bundle_id (domain_bundle_id(191))`,
    `ALTER TABLE master_data ADD INDEX IF NOT EXISTS idx_md_developer_company_url (developer_company_url(191))`,
    // Website "Get Started" form qualification questions — leads.mediation/
    // comment already existed (legacy BA-upload columns) but are unrelated
    // to this new source, so these three are purpose-built rather than
    // repurposing ambiguous old columns. The submitted "Message" free text
    // goes in the existing leads.comment column, not a new one.
    `ALTER TABLE leads ADD COLUMN IF NOT EXISTS current_mediation_platform VARCHAR(120) NULL`,
    `ALTER TABLE leads ADD COLUMN IF NOT EXISTS monthly_ad_requests VARCHAR(64) NULL`,
    `ALTER TABLE leads ADD COLUMN IF NOT EXISTS preferred_integration_path VARCHAR(64) NULL`,
    // newsletter_subscribers gained a second sign-up source ("Newsletter",
    // alongside the existing "Publisher Yield Notes") — the same email can
    // now legitimately have one row per type, so the old single-column
    // UNIQUE on email has to come off (an install that already created the
    // table with it would otherwise reject a second type for an email
    // already on the first). DROP INDEX fails harmlessly (logged, not
    // fatal — same as the pre-existing sdk/adapter skips below) on any
    // install that never had it, i.e. everything created via the schema
    // file above after this change.
    `ALTER TABLE newsletter_subscribers ADD COLUMN IF NOT EXISTS type VARCHAR(64) NOT NULL DEFAULT 'Newsletter'`,
    `ALTER TABLE newsletter_subscribers DROP INDEX email`,
    `ALTER TABLE newsletter_subscribers ADD INDEX IF NOT EXISTS idx_newsletter_email (email)`,
    `ALTER TABLE newsletter_subscribers ADD INDEX IF NOT EXISTS idx_newsletter_type (type)`,
    // `source_url` (raw referer URL) replaced with `source` (a short page
    // label the website sends explicitly, e.g. "Homepage", "Contact Page")
    // — a URL isn't useful for reporting which form on the site a
    // submission came from, the page name is. DROP COLUMN on an install
    // that never had source_url fails harmlessly, same pattern as the
    // DROP INDEX above.
    `ALTER TABLE website_inquiries ADD COLUMN IF NOT EXISTS source VARCHAR(100) NULL`,
    `ALTER TABLE website_inquiries DROP COLUMN source_url`,
    `ALTER TABLE newsletter_subscribers ADD COLUMN IF NOT EXISTS source VARCHAR(100) NULL`,
    `ALTER TABLE newsletter_subscribers DROP COLUMN source_url`,
    // leads.channel becomes "Lead Type" in the UI — expanded from just
    // Inbound/Outbound to also cover Referral and Events sourcing. MODIFY is
    // naturally idempotent (safe to run every deploy), unlike ADD COLUMN.
    `ALTER TABLE leads MODIFY COLUMN channel ENUM('Inbound','Outbound','Referral','Events') NULL`,
    // "Where did you hear about us" — a marketing-attribution field on the
    // "Get Started" form, captured on the raw inquiry only (like `source`),
    // not copied onto the Lead itself.
    `ALTER TABLE website_inquiries ADD COLUMN IF NOT EXISTS hear_about_us VARCHAR(120) NULL`,
    // MAU — mirrors DAU in every way (same type, same position, same
    // rollup/export/filter wiring) across Master Data, Company, and Strategy.
    `ALTER TABLE master_data ADD COLUMN IF NOT EXISTS mau VARCHAR(64) NULL AFTER dau`,
  ]

  for (const sql of alters) {
    try {
      // Some MySQL/MariaDB versions don't support IF NOT EXISTS on ADD
      // COLUMN at all (syntax error, not a "duplicate column" error) —
      // always fall back to a plain ALTER on any failure here, and only
      // treat the fallback's own "Duplicate column" as the column already
      // existing. (Previously this checked the first error's message for
      // the substring "IF NOT EXISTS" and treated that as success too — but
      // that phrase also appears in the *syntax* error itself, so it was
      // silently skipping the fallback and never actually adding the column.)
      await conn.query(sql)
    } catch (e) {
      const plain = sql.replace(' IF NOT EXISTS', '')
      try {
        await conn.query(plain)
      } catch (e2) {
        if (!/Duplicate column|Duplicate key name/i.test(e2.message)) console.warn('alter skip:', e2.message)
      }
    }
  }

  // Seed the real set of team names already load-bearing in business logic
  // (POC roster queries, SD pods, BA's master-data pagination, etc.) — not
  // just the ones the old hardcoded UI dropdown happened to list. Idempotent
  // via the UNIQUE `name` column.
  const knownTeams = [
    ['Root', 'Leadership — MD / CEO / PM / PD'],
    ['BA', 'Business Analyst — bulk-uploads Master Data'],
    ['POC', 'POC — contact sourcing'],
    ['Outreach', 'BD Outreach — meets publishers in person'],
    ['Calling', 'BD Calling — engages publishers by phone'],
    ['SD', 'Sales Development — SDM / SDR / TAM'],
    ['AM', 'Account Management'],
  ]
  for (const [name, description] of knownTeams) {
    try {
      await conn.query(
        `INSERT IGNORE INTO teams (id, name, description) VALUES (?, ?, ?)`,
        [`TEAM-${name.toUpperCase()}`, name, description]
      )
    } catch (e) {
      console.warn('team seed skip:', e.message)
    }
  }

  // Backfill the Team for the 9 built-in seeded roles (server/src/seed/orgData.js
  // ROLE_IDS) — the `roles.team` column is new, so every pre-existing role
  // starts with team = NULL, which means it silently matches no team in the
  // User form's Team → Role cascade. Only fills in NULLs, so it never
  // overwrites a team an admin has since set via the Roles screen.
  const roleTeamBackfill = [
    ['role-root', 'Root'],
    ['role-ba', 'BA'],
    ['role-poc', 'POC'],
    ['role-outreach', 'Outreach'],
    ['role-calling', 'Calling'],
    ['role-sdm', 'SD'],
    ['role-sda', 'SD'],
    ['role-tam', 'SD'],
    ['role-am', 'AM'],
  ]
  for (const [roleId, teamName] of roleTeamBackfill) {
    try {
      await conn.query(
        `UPDATE roles SET team = ? WHERE id = ? AND team IS NULL`,
        [teamName, roleId]
      )
    } catch (e) {
      console.warn('role team backfill skip:', e.message)
    }
  }

  // `totp_setup_completed` is a new column distinguishing "finished 2FA setup
  // at least once" from "admin disabled enforcement" — any user who was
  // already totp_enabled=1 under the old two-state model has obviously
  // completed setup, so backfill them straight to avoid re-forcing setup.
  try {
    await conn.query(`UPDATE users SET totp_setup_completed = 1 WHERE totp_enabled = 1 AND totp_setup_completed = 0`)
  } catch (e) {
    console.warn('totp_setup_completed backfill skip:', e.message)
  }

  // Ensure company_id on contacts via information_schema check
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'contacts' AND COLUMN_NAME = 'company_id'`,
    [dbName]
  )
  if (!cols.length) {
    await conn.query(`ALTER TABLE contacts ADD COLUMN company_id VARCHAR(64) NULL`)
    await conn.query(`ALTER TABLE contacts ADD INDEX idx_contacts_company (company_id)`)
  }

  for (const [table, col] of [
    ['leads', 'company_id'],
    ['leads', 'channel'],
    ['leads', 'primary_contact_id'],
    ['accounts', 'company_id'],
    ['deals', 'company_id'],
    ['contacts', 'seniority'],
    ['contacts', 'department'],
    ['leads', 'lead_source'],
    ['users', 'is_super'],
    ['users', 'must_reset_password'],
    ['users', 'reset_token'],
    ['users', 'reset_token_expires'],
  ]) {
    const [c] = await conn.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [dbName, table, col]
    )
    if (!c.length) {
      if (col === 'channel') {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN channel ENUM('Inbound','Outbound','Referral','Events') NULL`)
      } else if (col === 'is_super' || col === 'must_reset_password') {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` TINYINT(1) NOT NULL DEFAULT 0`)
      } else if (col === 'reset_token') {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN reset_token VARCHAR(128) NULL`)
      } else if (col === 'reset_token_expires') {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN reset_token_expires DATETIME NULL`)
      } else {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` VARCHAR(64) NULL`)
      }
    }
  }

  console.log(`Database "${dbName}" ready (companies + master_data).`)
  await conn.end()
}

main().catch((err) => {
  console.error('db:init failed:', err.message)
  process.exit(1)
})
