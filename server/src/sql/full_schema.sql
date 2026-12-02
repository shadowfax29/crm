-- TapMind CRM — full database schema (structure only, no data)
-- Exported from the live database 'tapmind_crm' (MariaDB 10.11.14-MariaDB-0ubuntu0.24.04.1) on 2026-11-23.
-- 27 tables. Load into an EMPTY database only — each table is dropped and
-- recreated, so loading it into a database with data would ERASE that data:
--   mysql -u <user> -p <database> < full_schema.sql
-- (The app's own setup — npm run server:init — creates the same tables.
--  Large-data indexes / full-text search / summary tables come from
--  npm run db:perf --prefix server.)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------
-- accounts
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `accounts`;
CREATE TABLE `accounts` (
  `id` varchar(64) NOT NULL,
  `lead_id` varchar(64) DEFAULT NULL,
  `account_name` varchar(255) NOT NULL,
  `legal_name` varchar(255) DEFAULT NULL,
  `account_type` varchar(80) DEFAULT NULL,
  `status` enum('In Discussion','Gone cold','Live (Closed Won)','Lost') NOT NULL DEFAULT 'In Discussion',
  `lost_reason` text DEFAULT NULL,
  `country` varchar(80) DEFAULT NULL,
  `website` varchar(512) DEFAULT NULL,
  `primary_contact_id` varchar(64) DEFAULT NULL,
  `account_owner` varchar(120) DEFAULT NULL,
  `account_owner_id` varchar(64) DEFAULT NULL,
  `source` varchar(64) DEFAULT NULL COMMENT 'from_lead | direct',
  `notes` text DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` varchar(120) DEFAULT NULL,
  `assigned_to_id` varchar(64) DEFAULT NULL,
  `assigned_to_name` varchar(120) DEFAULT NULL,
  `assigned_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `company_id` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_accounts_lead` (`lead_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- activities
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `activities`;
CREATE TABLE `activities` (
  `id` varchar(64) NOT NULL,
  `module` varchar(64) NOT NULL,
  `record_id` varchar(64) NOT NULL,
  `record_label` varchar(255) DEFAULT NULL,
  `action` varchar(64) NOT NULL,
  `detail` text DEFAULT NULL,
  `actor` varchar(120) DEFAULT NULL,
  `actor_id` varchar(64) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_act_record` (`module`,`record_id`),
  KEY `idx_act_actor` (`actor_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- companies
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `companies`;
CREATE TABLE `companies` (
  `id` varchar(64) NOT NULL,
  `seller_name` varchar(255) NOT NULL,
  `inventory_type` text DEFAULT NULL,
  `publisher_country` text DEFAULT NULL,
  `developer_company_url` text DEFAULT NULL,
  `app_website` text DEFAULT NULL,
  `tier` text DEFAULT NULL,
  `category` text DEFAULT NULL,
  `channel` enum('Inbound','Outbound') DEFAULT NULL COMMENT 'Set when engaging client → can convert to Lead',
  `status` varchar(64) NOT NULL DEFAULT 'Active',
  `lead_id` varchar(64) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `app_type` text DEFAULT NULL,
  `gam_partner` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `seller_name` (`seller_name`),
  KEY `idx_companies_channel` (`channel`),
  KEY `idx_companies_status` (`status`),
  KEY `idx_companies_inventory_type` (`inventory_type`(191)),
  KEY `idx_companies_app_type` (`app_type`(191)),
  KEY `idx_companies_country` (`publisher_country`(191)),
  KEY `idx_companies_category` (`category`(191)),
  KEY `idx_companies_tier` (`tier`(191)),
  KEY `idx_companies_gam_partner` (`gam_partner`(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- contacts
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `contacts`;
CREATE TABLE `contacts` (
  `id` varchar(64) NOT NULL,
  `lead_id` varchar(64) DEFAULT NULL,
  `account_id` varchar(64) DEFAULT NULL,
  `first_name` varchar(120) NOT NULL,
  `last_name` varchar(120) DEFAULT NULL,
  `designation` varchar(120) NOT NULL,
  `email` varchar(160) NOT NULL,
  `linkedin_id` varchar(512) NOT NULL,
  `contact_no` varchar(64) NOT NULL,
  `poc_country` varchar(80) NOT NULL,
  `country_code` varchar(16) NOT NULL,
  `social_link` varchar(512) DEFAULT NULL,
  `contact_category` enum('Qualified','Generic') NOT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'Active',
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` varchar(120) DEFAULT NULL,
  `assigned_to_id` varchar(64) DEFAULT NULL,
  `assigned_to_name` varchar(120) DEFAULT NULL,
  `assigned_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `company_id` varchar(64) DEFAULT NULL,
  `seniority` varchar(64) DEFAULT NULL,
  `department` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_contacts_lead` (`lead_id`),
  KEY `idx_contacts_company` (`company_id`),
  CONSTRAINT `fk_contacts_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- deals
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `deals`;
CREATE TABLE `deals` (
  `id` varchar(64) NOT NULL,
  `account_id` varchar(64) NOT NULL,
  `lead_id` varchar(64) DEFAULT NULL,
  `account_name` varchar(255) DEFAULT NULL,
  `deal_name` varchar(255) NOT NULL,
  `primary_contact_id` varchar(64) DEFAULT NULL,
  `deal_owner_id` varchar(64) DEFAULT NULL,
  `deal_owner_name` varchar(120) DEFAULT NULL,
  `stage` varchar(64) NOT NULL DEFAULT 'Lead - Assigned',
  `deal_type` varchar(64) DEFAULT NULL,
  `tapmind_solution` varchar(64) DEFAULT NULL,
  `current_mrr` varchar(64) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` varchar(120) DEFAULT NULL,
  `assigned_to_id` varchar(64) DEFAULT NULL,
  `assigned_to_name` varchar(120) DEFAULT NULL,
  `assigned_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `company_id` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_deals_account` (`account_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- distribution_logs
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `distribution_logs`;
CREATE TABLE `distribution_logs` (
  `id` varchar(64) NOT NULL,
  `run_date` date NOT NULL,
  `poc_user_id` varchar(64) NOT NULL,
  `poc_user_name` varchar(120) NOT NULL,
  `quota` int(11) NOT NULL,
  `assigned_count` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dist_day_user` (`run_date`,`poc_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- email_threads
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `email_threads`;
CREATE TABLE `email_threads` (
  `id` varchar(64) NOT NULL,
  `deal_id` varchar(64) DEFAULT NULL,
  `account_id` varchar(64) DEFAULT NULL,
  `lead_id` varchar(64) DEFAULT NULL,
  `subject` varchar(512) DEFAULT NULL,
  `direction` enum('outbound','inbound') NOT NULL,
  `to_email` varchar(160) DEFAULT NULL,
  `body` text DEFAULT NULL,
  `from_name` varchar(120) DEFAULT NULL,
  `from_user_id` varchar(64) DEFAULT NULL,
  `from_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- insertion_orders
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `insertion_orders`;
CREATE TABLE `insertion_orders` (
  `id` varchar(64) NOT NULL,
  `deal_id` varchar(64) NOT NULL,
  `account_id` varchar(64) DEFAULT NULL,
  `version` varchar(32) DEFAULT NULL,
  `status` enum('IO Internal Sent','IO Internal Approved','IO Internal Signed','IO External Sent','IO External Approved','IO External Signed','IO Stored') NOT NULL DEFAULT 'IO Internal Sent',
  `offered_solution` varchar(64) DEFAULT NULL,
  `inventory_type` varchar(64) DEFAULT NULL,
  `generated_by` varchar(120) DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` varchar(120) DEFAULT NULL,
  `assigned_to_id` varchar(64) DEFAULT NULL,
  `assigned_to_name` varchar(120) DEFAULT NULL,
  `assigned_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `effective_date` datetime DEFAULT NULL,
  `primary_contact_id` varchar(64) DEFAULT NULL,
  `billing_contact_id` varchar(64) DEFAULT NULL,
  `product_ad_format` varchar(120) DEFAULT NULL,
  `publisher_properties` varchar(255) DEFAULT NULL,
  `deal_type` varchar(32) DEFAULT NULL,
  `flight_start_date` date DEFAULT NULL,
  `flight_end_date` date DEFAULT NULL,
  `geography` varchar(120) DEFAULT NULL,
  `payment_terms` varchar(64) DEFAULT NULL,
  `payment_threshold` varchar(64) DEFAULT NULL,
  `tax_id` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- leads
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `leads`;
CREATE TABLE `leads` (
  `id` varchar(64) NOT NULL,
  `date_of_lead_provided` date DEFAULT NULL,
  `lead_assigned_by` varchar(120) DEFAULT NULL,
  `provided_to` varchar(120) DEFAULT NULL,
  `seller_name` varchar(255) NOT NULL,
  `inventory_type` varchar(64) DEFAULT NULL,
  `domain_bundle_id` varchar(255) DEFAULT NULL,
  `app_name` varchar(255) DEFAULT NULL,
  `app_website` varchar(512) DEFAULT NULL,
  `ads_txt_url` varchar(512) DEFAULT NULL,
  `developer_company_url` varchar(512) DEFAULT NULL,
  `publisher_country` varchar(80) DEFAULT NULL,
  `dau` varchar(64) DEFAULT NULL,
  `last_30_days_downloads` varchar(64) DEFAULT NULL,
  `mediation` varchar(120) DEFAULT NULL,
  `sdk` varchar(120) DEFAULT NULL,
  `adapter` varchar(120) DEFAULT NULL,
  `top_3_countries` varchar(255) DEFAULT NULL,
  `in_app_purchase` varchar(16) DEFAULT NULL,
  `contains_ads` varchar(16) DEFAULT NULL,
  `category` varchar(120) DEFAULT NULL,
  `active_status` varchar(64) DEFAULT NULL,
  `installs` varchar(64) DEFAULT NULL,
  `tier` varchar(32) DEFAULT NULL,
  `rating` varchar(32) DEFAULT NULL,
  `reviews` varchar(64) DEFAULT NULL,
  `content_rating` varchar(64) DEFAULT NULL,
  `using_gam` varchar(32) DEFAULT NULL,
  `status` varchar(64) NOT NULL DEFAULT 'Lead - Assigned',
  `bd_function` varchar(32) DEFAULT NULL COMMENT 'Outreach | Calling',
  `outreach_engagement` varchar(64) DEFAULT NULL,
  `final_status` varchar(64) DEFAULT NULL,
  `comment` text DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` varchar(120) DEFAULT NULL,
  `assigned_to_id` varchar(64) DEFAULT NULL,
  `assigned_to_name` varchar(120) DEFAULT NULL,
  `assigned_team` varchar(32) DEFAULT NULL,
  `assigned_by_id` varchar(64) DEFAULT NULL,
  `assigned_by_name` varchar(120) DEFAULT NULL,
  `poc_user_id` varchar(64) DEFAULT NULL,
  `poc_user_name` varchar(120) DEFAULT NULL,
  `outreach_user_id` varchar(64) DEFAULT NULL,
  `outreach_user_name` varchar(120) DEFAULT NULL,
  `calling_user_id` varchar(64) DEFAULT NULL,
  `calling_user_name` varchar(120) DEFAULT NULL,
  `sdm_user_id` varchar(64) DEFAULT NULL,
  `sdm_user_name` varchar(120) DEFAULT NULL,
  `sda_user_id` varchar(64) DEFAULT NULL,
  `sda_user_name` varchar(120) DEFAULT NULL,
  `distributed_at` datetime DEFAULT NULL,
  `sourced_at` datetime DEFAULT NULL,
  `upload_batch_id` varchar(64) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `company_id` varchar(64) DEFAULT NULL,
  `channel` enum('Inbound','Outbound','Referral','Events') DEFAULT NULL,
  `primary_contact_id` varchar(64) DEFAULT NULL,
  `lead_source` varchar(64) DEFAULT NULL,
  `current_mediation_platform` varchar(120) DEFAULT NULL,
  `monthly_ad_requests` varchar(64) DEFAULT NULL,
  `preferred_integration_path` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_leads_status` (`status`),
  KEY `idx_leads_poc` (`poc_user_id`),
  KEY `idx_leads_assigned` (`assigned_to_id`),
  KEY `idx_leads_date` (`date_of_lead_provided`),
  KEY `idx_leads_batch` (`upload_batch_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- lead_notes
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `lead_notes`;
CREATE TABLE `lead_notes` (
  `id` varchar(64) NOT NULL,
  `lead_id` varchar(64) NOT NULL,
  `body` text NOT NULL,
  `created_by_id` varchar(64) NOT NULL,
  `created_by_name` varchar(120) NOT NULL,
  `created_by_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_lead_notes_lead` (`lead_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- live_accounts
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `live_accounts`;
CREATE TABLE `live_accounts` (
  `id` varchar(64) NOT NULL,
  `account_id` varchar(64) NOT NULL,
  `deal_id` varchar(64) DEFAULT NULL,
  `account_name` varchar(255) DEFAULT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'Active',
  `live_date` date DEFAULT NULL,
  `account_manager` varchar(120) DEFAULT NULL,
  `current_mrr` varchar(64) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` varchar(120) DEFAULT NULL,
  `assigned_to_id` varchar(64) DEFAULT NULL,
  `assigned_to_name` varchar(120) DEFAULT NULL,
  `assigned_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `renewal_date` date DEFAULT NULL,
  `onboarding_stage` varchar(64) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- master_data
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `master_data`;
CREATE TABLE `master_data` (
  `id` varchar(64) NOT NULL,
  `company_id` varchar(64) NOT NULL,
  `date_of_lead_provided` date DEFAULT NULL,
  `lead_assigned_by` text DEFAULT NULL,
  `provided_to` text DEFAULT NULL,
  `seller_name` varchar(255) NOT NULL,
  `inventory_type` text DEFAULT NULL,
  `domain_bundle_id` text DEFAULT NULL,
  `app_name` text DEFAULT NULL,
  `app_website` text DEFAULT NULL,
  `ads_txt_url` text DEFAULT NULL,
  `developer_company_url` text DEFAULT NULL,
  `publisher_country` text DEFAULT NULL,
  `dau` text DEFAULT NULL,
  `mau` text DEFAULT NULL,
  `last_30_days_downloads` text DEFAULT NULL,
  `mediation` text DEFAULT NULL,
  `top_3_countries` text DEFAULT NULL,
  `in_app_purchase` text DEFAULT NULL,
  `contains_ads` text DEFAULT NULL,
  `category` text DEFAULT NULL,
  `active_status` text DEFAULT NULL,
  `installs` text DEFAULT NULL,
  `tier` text DEFAULT NULL,
  `rating` text DEFAULT NULL,
  `reviews` text DEFAULT NULL,
  `content_rating` text DEFAULT NULL,
  `using_gam` text DEFAULT NULL,
  `upload_batch_id` text DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `app_type` text DEFAULT NULL,
  `gam_partner` text DEFAULT NULL,
  `sdk_adapters` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_md_company` (`company_id`),
  KEY `idx_md_seller` (`seller_name`),
  KEY `idx_md_batch` (`upload_batch_id`(191)),
  KEY `idx_md_inventory_type` (`inventory_type`(191)),
  KEY `idx_md_app_type` (`app_type`(191)),
  KEY `idx_md_country` (`publisher_country`(191)),
  KEY `idx_md_tier` (`tier`(191)),
  KEY `idx_md_mediation` (`mediation`(191)),
  KEY `idx_md_gam_partner` (`gam_partner`(191)),
  KEY `idx_md_category` (`category`(191)),
  KEY `idx_md_active_status` (`active_status`(191)),
  KEY `idx_md_in_app_purchase` (`in_app_purchase`(191)),
  KEY `idx_md_contains_ads` (`contains_ads`(191)),
  KEY `idx_md_using_gam` (`using_gam`(191)),
  KEY `idx_md_lead_assigned_by` (`lead_assigned_by`(191)),
  KEY `idx_md_app_name` (`app_name`(191)),
  KEY `idx_md_domain_bundle_id` (`domain_bundle_id`(191)),
  KEY `idx_md_developer_company_url` (`developer_company_url`(191)),
  CONSTRAINT `fk_md_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- meetings
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `meetings`;
CREATE TABLE `meetings` (
  `id` varchar(64) NOT NULL,
  `title` varchar(255) NOT NULL,
  `lead_id` varchar(64) DEFAULT NULL,
  `account_id` varchar(64) DEFAULT NULL,
  `contact_id` varchar(64) DEFAULT NULL,
  `deal_id` varchar(64) DEFAULT NULL,
  `meeting_link` text DEFAULT NULL,
  `client_poc_details` text DEFAULT NULL,
  `context` text DEFAULT NULL,
  `email_history` text DEFAULT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'Scheduled',
  `date_time` datetime DEFAULT NULL,
  `owner_id` varchar(64) DEFAULT NULL,
  `owner_name` varchar(120) DEFAULT NULL,
  `created_by_id` varchar(64) DEFAULT NULL,
  `created_by_name` varchar(120) DEFAULT NULL,
  `assigned_to_id` varchar(64) DEFAULT NULL,
  `assigned_to_name` varchar(120) DEFAULT NULL,
  `assigned_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `meeting_type` varchar(64) DEFAULT NULL,
  `meeting_variant` varchar(32) DEFAULT NULL,
  `follow_up_date` date DEFAULT NULL,
  `notes` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_meetings_lead` (`lead_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- meeting_assignees
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `meeting_assignees`;
CREATE TABLE `meeting_assignees` (
  `id` varchar(64) NOT NULL,
  `meeting_id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `user_name` varchar(120) NOT NULL,
  `user_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_meeting_assignee` (`meeting_id`,`user_id`),
  KEY `idx_meeting_assignees_meeting` (`meeting_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- meeting_notes
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `meeting_notes`;
CREATE TABLE `meeting_notes` (
  `id` varchar(64) NOT NULL,
  `meeting_id` varchar(64) NOT NULL,
  `body` text NOT NULL,
  `created_by_id` varchar(64) NOT NULL,
  `created_by_name` varchar(120) NOT NULL,
  `created_by_team` varchar(32) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_meeting_notes_meeting` (`meeting_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- newsletter_subscribers
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `newsletter_subscribers`;
CREATE TABLE `newsletter_subscribers` (
  `id` varchar(64) NOT NULL,
  `email` varchar(160) NOT NULL,
  `name` varchar(120) DEFAULT NULL,
  `type` varchar(64) NOT NULL DEFAULT 'Newsletter',
  `source` varchar(100) DEFAULT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'subscribed',
  `contact_id` varchar(64) DEFAULT NULL,
  `subscribed_at` datetime NOT NULL DEFAULT current_timestamp(),
  `unsubscribed_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_newsletter_email` (`email`),
  KEY `idx_newsletter_status` (`status`),
  KEY `idx_newsletter_type` (`type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- poc_company_deliveries
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `poc_company_deliveries`;
CREATE TABLE `poc_company_deliveries` (
  `id` varchar(64) NOT NULL,
  `company_id` varchar(64) NOT NULL,
  `poc_user_id` varchar(64) NOT NULL,
  `poc_user_name` varchar(120) NOT NULL,
  `run_date` date NOT NULL,
  `source` varchar(16) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pcd_company` (`company_id`),
  KEY `idx_pcd_poc` (`poc_user_id`),
  CONSTRAINT `fk_pcd_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- poc_email_logs
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `poc_email_logs`;
CREATE TABLE `poc_email_logs` (
  `id` varchar(64) NOT NULL,
  `poc_user_id` varchar(64) NOT NULL,
  `poc_user_name` varchar(120) NOT NULL,
  `poc_email` varchar(160) NOT NULL,
  `run_date` date NOT NULL,
  `frequency` varchar(16) NOT NULL,
  `company_count` int(11) NOT NULL DEFAULT 0,
  `status` enum('sent','failed') NOT NULL,
  `error_message` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_pel_poc` (`poc_user_id`),
  KEY `idx_pel_run_date` (`run_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- poc_settings
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `poc_settings`;
CREATE TABLE `poc_settings` (
  `user_id` varchar(64) NOT NULL,
  `frequency` enum('daily','weekly') NOT NULL DEFAULT 'daily',
  `pending_frequency` enum('daily','weekly') DEFAULT NULL,
  `pending_effective_date` date DEFAULT NULL,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_poc_settings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- publisher_referrals
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `publisher_referrals`;
CREATE TABLE `publisher_referrals` (
  `id` varchar(64) NOT NULL,
  `referrer_first_name` varchar(120) NOT NULL,
  `referrer_last_name` varchar(120) NOT NULL,
  `referrer_email` varchar(160) NOT NULL,
  `message` text DEFAULT NULL,
  `publisher_name` varchar(255) NOT NULL,
  `publisher_email` varchar(160) NOT NULL,
  `website_url` varchar(255) NOT NULL,
  `publisher_type` varchar(64) NOT NULL,
  `source` varchar(100) DEFAULT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'received',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_pr_referrer_email` (`referrer_email`),
  KEY `idx_pr_publisher_email` (`publisher_email`),
  KEY `idx_pr_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- roles
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles` (
  `id` varchar(64) NOT NULL,
  `name` varchar(120) NOT NULL,
  `description` text DEFAULT NULL,
  `is_system` tinyint(1) NOT NULL DEFAULT 0,
  `status` enum('Active','Inactive') NOT NULL DEFAULT 'Active',
  `privileges` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`privileges`)),
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `data_count_per_user` int(11) DEFAULT NULL,
  `team` varchar(120) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- strategies
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `strategies`;
CREATE TABLE `strategies` (
  `id` varchar(64) NOT NULL,
  `name` varchar(255) NOT NULL,
  `filters_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`filters_json`)),
  `company_ids_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`company_ids_json`)),
  `company_count` int(11) NOT NULL DEFAULT 0,
  `export_payload` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`export_payload`)),
  `exported_by_id` varchar(64) NOT NULL,
  `exported_by_name` varchar(120) NOT NULL,
  `exported_by_team` varchar(32) DEFAULT NULL,
  `file_name` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `frequency` enum('daily','weekly') NOT NULL DEFAULT 'daily',
  `last_download_date` date DEFAULT NULL,
  `cycle_monday` date DEFAULT NULL,
  `updated_by_id` varchar(64) DEFAULT NULL,
  `updated_by_name` varchar(120) DEFAULT NULL,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_strategies_user` (`exported_by_id`),
  KEY `idx_strategies_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- strategy_company_claims
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `strategy_company_claims`;
CREATE TABLE `strategy_company_claims` (
  `id` varchar(64) NOT NULL,
  `company_id` varchar(64) NOT NULL,
  `strategy_id` varchar(64) DEFAULT NULL,
  `claimed_by_id` varchar(64) NOT NULL,
  `claimed_by_name` varchar(120) DEFAULT NULL,
  `action` varchar(255) DEFAULT NULL,
  `claimed_at` datetime NOT NULL DEFAULT current_timestamp(),
  `expires_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_claims_company` (`company_id`),
  KEY `idx_claims_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- teams
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `teams`;
CREATE TABLE `teams` (
  `id` varchar(64) NOT NULL,
  `name` varchar(120) NOT NULL,
  `description` text DEFAULT NULL,
  `status` enum('Active','Inactive') NOT NULL DEFAULT 'Active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- upload_batches
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `upload_batches`;
CREATE TABLE `upload_batches` (
  `id` varchar(64) NOT NULL,
  `uploaded_by_id` varchar(64) NOT NULL,
  `uploaded_by_name` varchar(120) NOT NULL,
  `file_name` varchar(255) DEFAULT NULL,
  `total_rows` int(11) NOT NULL DEFAULT 0,
  `success_rows` int(11) NOT NULL DEFAULT 0,
  `failed_rows` int(11) NOT NULL DEFAULT 0,
  `errors_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`errors_json`)),
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- users
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` varchar(64) NOT NULL,
  `name` varchar(120) NOT NULL,
  `email` varchar(160) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role_id` varchar(64) NOT NULL,
  `team` varchar(32) NOT NULL,
  `sub_team` varchar(64) DEFAULT NULL COMMENT 'e.g. Outreach-T1, Outreach-T2, SD1',
  `title` varchar(80) NOT NULL,
  `is_root` tinyint(1) NOT NULL DEFAULT 0,
  `is_team_lead` tinyint(1) NOT NULL DEFAULT 0,
  `status` enum('Active','Inactive') NOT NULL DEFAULT 'Active',
  `avatar_color` varchar(16) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `is_super` tinyint(1) NOT NULL DEFAULT 0,
  `must_reset_password` tinyint(1) NOT NULL DEFAULT 0,
  `reset_token` varchar(128) DEFAULT NULL,
  `reset_token_expires` datetime DEFAULT NULL,
  `totp_secret` text DEFAULT NULL,
  `totp_enabled` tinyint(1) NOT NULL DEFAULT 0,
  `totp_backup_codes` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`totp_backup_codes`)),
  `totp_setup_completed` tinyint(1) NOT NULL DEFAULT 0,
  `active_session_id` varchar(64) DEFAULT NULL,
  `failed_login_attempts` tinyint(4) NOT NULL DEFAULT 0,
  `lockout_until` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `fk_users_role` (`role_id`),
  CONSTRAINT `fk_users_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ----------------------------------------------------------------
-- website_inquiries
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS `website_inquiries`;
CREATE TABLE `website_inquiries` (
  `id` varchar(64) NOT NULL,
  `first_name` varchar(120) NOT NULL,
  `last_name` varchar(120) NOT NULL,
  `email` varchar(160) NOT NULL,
  `company_name` varchar(255) NOT NULL,
  `country` varchar(80) DEFAULT NULL,
  `mediation_platform` varchar(120) DEFAULT NULL,
  `monthly_ad_requests` varchar(64) DEFAULT NULL,
  `integration_path` varchar(64) DEFAULT NULL,
  `message` text DEFAULT NULL,
  `source` varchar(100) DEFAULT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'processed',
  `error_message` varchar(255) DEFAULT NULL,
  `company_id` varchar(64) DEFAULT NULL,
  `contact_id` varchar(64) DEFAULT NULL,
  `lead_id` varchar(64) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `hear_about_us` varchar(120) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_wi_email` (`email`),
  KEY `idx_wi_status` (`status`),
  KEY `idx_wi_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

SET FOREIGN_KEY_CHECKS = 1;
