export const TEAMS = {
  ROOT: 'Root',
  BA: 'BA',
  POC: 'POC',
  OUTREACH: 'Outreach',
  CALLING: 'Calling',
  SD: 'SD',
  AM: 'AM',
}

export const LEAD_STATUSES = [
  'Lead - Assigned',
  'In-discussion',
  'Gone Cold',
  'Lost',
  'Junk',
  'Not Qualified',
  'Reassigned',
]

export const ACCOUNT_STATUSES = [
  'In Discussion',
  'Gone cold',
  'Live (Closed Won)',
  'Lost',
]

export const DEAL_STAGES = ['Lead - Assigned', 'In-discussion', 'Won', 'Gone Cold', 'Lost', 'Reassigned']

export const IO_STATUSES = [
  'IO Internal Sent',
  'IO Internal Approved',
  'IO Internal Signed',
  'IO External Sent',
  'IO External Approved',
  'IO External Signed',
  'IO Stored',
]

/** Lead list columns visible per team (PoC Template letters → field keys) */
export const LEAD_COLUMNS_BY_TEAM = {
  POC: [
    'date_of_lead_provided', // A
    'seller_name',           // D
    'inventory_type',        // E
    'domain_bundle_id',      // F
    'app_name',              // G
    'app_website',           // H
    'developer_company_url', // J
    'publisher_country',     // K
    'status',
    'tier',
  ],
  Outreach: [
    'seller_name', 'inventory_type', 'domain_bundle_id', 'app_name', 'app_website',
    'ads_txt_url', 'developer_company_url', 'publisher_country', 'dau',
    'last_30_days_downloads', 'mediation', 'sdk', 'adapter', 'top_3_countries',
    'in_app_purchase', 'contains_ads', 'category', 'active_status', 'installs',
    'tier', 'rating', 'reviews', 'content_rating', 'using_gam', 'status',
  ],
  Calling: null, // same as Outreach — resolved in code
}

LEAD_COLUMNS_BY_TEAM.Calling = LEAD_COLUMNS_BY_TEAM.Outreach
