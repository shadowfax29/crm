// Single source of truth for every dropdown across the app.
// Values are taken verbatim from CRM_Requirements.xlsx where specified.
// Where the sheet did not enumerate explicit options (marked below), a
// reasonable standard CRM convention was used per the business-flow doc.

export const OWNER_ROLES = [
  'BDR — Business Development Representative',
  'SDM — Sales Development Manager',
  'SDR — Sales Development Representative',
  'SDA — Sales Development Associate',
  'TAM — Technical Account Manager',
  'AM — Account Manager',
]

export const BD_FUNCTIONS = [
  { key: 'Outreach', label: 'Outreach', hint: 'Meeting the publisher in person / outside' },
  { key: 'Calling', label: 'Calling', hint: 'Reaching the publisher over a call' },
  { key: 'Email', label: 'Email', hint: 'Written outreach and follow-up' },
]

// Added when the "OS Type" / "GAM Partner" Master Data columns were introduced
// (not from the original requirements sheet) — OS Type is a fixed platform
// classification (internal field name stays app_type); GAM Partner is free
// text (the specific reseller/partner name).
export const APP_TYPES = ['iOS', 'Android', 'Web', 'CTV']

export const LEAD_TIERS = ['Tier 1', 'Tier 2', 'Tier 3']
export const PUBLISHER_TYPES = ['App', 'Web', 'CTV', 'OTT', 'Gaming']
export const PUBLISHER_CATEGORIES = ['Gaming', 'Utility', 'Simulator']
export const LEAD_TYPES = ['New Publisher', 'Existing Publisher Expansion', 'Reactivation', 'Referral']
export const LEAD_FLOWS = ['Email', 'LinkedIn', 'Whatsapp', 'Calling', 'Inbound']

// "Lead Type" shown in the Lead table/form — how the lead was sourced.
// Backed by the `leads.channel` DB column. Named LEAD_CHANNELS here (not
// LEAD_TYPES, already taken above by an unrelated, unused option set) to
// avoid confusion between the two.
export const LEAD_CHANNELS = ['Inbound', 'Outbound', 'Referral', 'Events']
export const LEAD_CHANNEL_COLORS = {
  Inbound: 'green',
  Outbound: 'blue',
  Referral: 'purple',
  Events: 'amber',
}

// Lead module's own Inventory Type — separate from the broader APP_TYPES
// (iOS/Android/Web/CTV) used by Company/Master Data, which stay unchanged.
export const LEAD_INVENTORY_TYPES = ['App', 'Web', 'OTT', 'CTV']

// Shared between the Create Lead form and the Lead detail page's inline
// editor — was previously duplicated as a local const in LeadDetail.jsx.
export const LEAD_SOURCES = [
  'Outreach', 'Outreach - Cold calling', 'Direct Cold Calling', 'Inbound - Website',
  'Inbound - Event', 'Referral - Outreach', 'Referral - Cold Calling', 'Referral - Management',
  'Management Priority', 'Live Partner - Referral', 'Other - Mentioned in Description',
]

// Not explicitly enumerated in the sheet — standard funnel stages implied by section 7 (Lead conversion flow)
export const LEAD_STATUSES = ['New', 'Contacted', 'Qualified', 'Converted', 'Unqualified']

export const SENIORITY_LEVELS = ['Associate', 'Manager', 'Director', 'Stakeholder']
export const COMMUNICATION_MEDIUMS = ['Email', 'LinkedIn', 'Calling']
export const DEPARTMENTS = ['Ad Ops', 'Finance', 'Business Development', 'Sales', 'Management']
export const POC_STATUSES = ['Active', 'Inactive', 'Left Org', 'OOO']

// Not explicitly enumerated — reasonable classification for a publisher account
export const ACCOUNT_TYPES = ['App Publisher', 'Web Publisher', 'CTV/OTT Publisher', 'Gaming Publisher', 'Network/Reseller']
export const ACCOUNT_STATUSES = ['Active', 'Inactive', 'Lost', 'Won']

export const DEAL_OWNER_DESIGNATIONS = ['SDM', 'SDR', 'SDA', 'TAM', 'AM']
export const DEAL_TYPES = ['New', 'Existing', 'Cross-sell', 'Up-sell', 'Reactivation']

// Kanban stages — not explicitly enumerated in sheet; using the funnel from section 10 of the brief
export const DEAL_STAGES = ['Lead - Assigned', 'In-discussion', 'Won', 'Gone Cold', 'Lost', 'Reassigned']

export const TAPMIND_SOLUTIONS = ['MarketPlace', 'Publishing', 'User Acquisition', 'Platform']
export const CURRENT_MONETIZATION_OPTIONS = ['Programmatic', 'Direct', 'Programmatic + Direct']
export const FIT_LEVELS = ['High', 'Medium', 'Low']

export const MEETING_STATUSES = ['Scheduled', 'Completed', 'Cancelled', 'Rescheduled']
// Not explicitly enumerated — standard meeting purposes for a publisher-facing team
export const MEETING_TYPES = ['Intro Call', 'Discovery', 'TAM Deep-dive', 'Negotiation', 'Onboarding', 'QBR', 'Check-in']
// Added per explicit request — how the meeting itself takes place. "Meeting
// Link" is the only variant that unlocks the meeting-link field on the form.
export const MEETING_VARIANTS = ['Meeting Link', 'F2F', 'Calling']

export const LIVE_ACCOUNT_STATUSES = ['Active', 'At Risk', 'Churned', 'Paused']

export const IO_VERSIONS = ['V1.0', 'V1.1', 'V1.2', 'V2.0']
export const IO_STATUSES = [
  'Draft', 'Sent', 'Under TapMind Approval', 'Update Required',
  'Sent to Publisher', 'Publisher Approval', 'Publisher Signed', 'Stored',
]

// Widened from a 9-country shortlist (which is all CRM_Requirements.xlsx
// enumerated) to the full set of UN member states + commonly-used
// territories — a publisher/client base spans far more than 9 countries,
// and the original short list was silently rejecting anything else. "Other"
// stays last as the catch-all for anything still missing.
export const COUNTRIES = [
  'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Argentina', 'Armenia', 'Australia', 'Austria',
  'Azerbaijan', 'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin',
  'Bhutan', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso',
  'Burundi', 'Cambodia', 'Cameroon', 'Canada', 'Cape Verde', 'Central African Republic', 'Chad', 'Chile',
  'China', 'Colombia', 'Comoros', 'Congo (DRC)', 'Congo (Republic)', 'Costa Rica', 'Croatia', 'Cuba',
  'Cyprus', 'Czech Republic', 'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt',
  'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Fiji', 'Finland',
  'France', 'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala', 'Guinea',
  'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hong Kong', 'Hungary', 'Iceland', 'India', 'Indonesia',
  'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan', 'Kenya',
  'Kiribati', 'Kosovo', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya',
  'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macau', 'Madagascar', 'Malawi', 'Malaysia', 'Maldives',
  'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico', 'Micronesia', 'Moldova',
  'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar', 'Namibia', 'Nauru', 'Nepal',
  'Netherlands', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'North Macedonia', 'Norway',
  'Oman', 'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines',
  'Poland', 'Portugal', 'Puerto Rico', 'Qatar', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis',
  'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa', 'San Marino', 'Sao Tome and Principe',
  'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore', 'Slovakia', 'Slovenia',
  'Solomon Islands', 'Somalia', 'South Africa', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka', 'Sudan',
  'Suriname', 'Sweden', 'Switzerland', 'Syria', 'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste',
  'Togo', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Tuvalu', 'UAE', 'Uganda',
  'Ukraine', 'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan', 'Vanuatu', 'Vatican City',
  'Venezuela', 'Vietnam', 'Yemen', 'Zambia', 'Zimbabwe', 'Other',
]
