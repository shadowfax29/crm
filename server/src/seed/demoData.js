// Demo/dummy CRM data covering the whole lifecycle:
//   master_data → companies → leads → accounts → deals + insertion orders → live accounts
// Idempotent: every row has a fixed "demo-*" id and uses INSERT IGNORE, so re-running is safe.
// Run:  npm run db:demo --prefix server      (needs `db:init` + `db:seed` first — users must exist)
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import { query } from '../config/db.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

const insert = async (table, rows) => {
  for (const row of rows) {
    const cols = Object.keys(row)
    await query(
      `INSERT IGNORE INTO ${table} (${cols.join(',')}) VALUES (${cols.map((c) => ':' + c).join(',')})`,
      row
    )
  }
  console.log(`  ${table}: ${rows.length}`)
}

const U = {
  ba: { id: 'u-ba-1', name: 'Neha Sinha' },
  sdm: { id: 'u-sdm-1', name: 'Deepika' },
  sdr: { id: 'u-sda-1', name: 'EMP 1' },
  tam: { id: 'u-tam-1', name: 'TAM 1' },
  am: { id: 'u-am-1', name: 'Akshay V' },
}
const own = (u, team) => ({
  created_by_id: u.id, created_by_name: u.name,
  assigned_to_id: u.id, assigned_to_name: u.name, assigned_team: team,
})

const sellers = [
  ['Nimbus Gaming Studios', 'App', 'Android', 'United States', 'Gaming', 'Tier 1', 'https://nimbusgames.example'],
  ['PixelForge Games', 'App', 'iOS', 'United Kingdom', 'Gaming', 'Tier 1', 'https://pixelforge.example'],
  ['Zenith Utilities', 'App', 'Android', 'India', 'Utility', 'Tier 2', 'https://zenithutils.example'],
  ['StreamNest Media', 'CTV', 'CTV', 'United States', 'Entertainment', 'Tier 1', 'https://streamnest.example'],
  ['Lumen News Network', 'Web', 'Web', 'Germany', 'News', 'Tier 2', 'https://lumennews.example'],
  ['Orbit Puzzle Labs', 'App', 'Android', 'Brazil', 'Gaming', 'Tier 3', 'https://orbitpuzzles.example'],
  ['FitTrack Apps', 'App', 'iOS', 'Canada', 'Health & Fitness', 'Tier 2', 'https://fittrack.example'],
  ['Hexa Simulators', 'App', 'Android', 'Turkey', 'Simulator', 'Tier 2', 'https://hexasim.example'],
]
const cid = (i) => `demo-co-${i + 1}`

async function main() {
  console.log('Seeding demo data…')

  await insert('upload_batches', [{
    id: 'demo-batch-1', uploaded_by_id: U.ba.id, uploaded_by_name: U.ba.name,
    file_name: 'demo-master-data.xlsx', total_rows: 12, success_rows: 12, failed_rows: 0,
  }])

  // Companies (status: Active until engaged; channel set once BD engages)
  const channels = ['Outbound', 'Inbound', null, 'Outbound', 'Inbound', null, 'Outbound', null]
  await insert('companies', sellers.map((s, i) => ({
    id: cid(i), seller_name: s[0], inventory_type: s[1], app_type: s[2], publisher_country: s[3],
    category: s[4], tier: s[5], developer_company_url: s[6], app_website: s[6],
    gam_partner: i % 2 ? 'Google Certified Publishing Partner' : null,
    channel: channels[i], status: 'Active',
    notes: 'Demo company', created_by_id: U.ba.id, created_by_name: U.ba.name,
  })))

  // Master data: one row per property, rolled up under its company
  const props = [
    [0, 'Nimbus Raiders', 'com.nimbus.raiders', '1.2M', 'AppLovin MAX', '5M+'],
    [0, 'Nimbus Racers', 'com.nimbus.racers', '640K', 'AppLovin MAX', '1M+'],
    [1, 'Pixel Quest', 'id1234501', '900K', 'ironSource', '2M+'],
    [1, 'Pixel Tactics', 'id1234502', '310K', 'ironSource', '500K+'],
    [2, 'Zen Cleaner', 'com.zenith.cleaner', '450K', 'AdMob', '10M+'],
    [3, 'StreamNest TV', 'streamnest.tv', '280K', 'Google Ad Manager', '1M+'],
    [4, 'Lumen Daily', 'lumennews.example', '1.8M', 'Prebid', 'n/a'],
    [5, 'Orbit Blocks', 'com.orbit.blocks', '120K', 'AdMob', '1M+'],
    [5, 'Orbit Words', 'com.orbit.words', '80K', 'AdMob', '500K+'],
    [6, 'FitTrack Pro', 'id9876501', '210K', 'AppLovin MAX', '1M+'],
    [7, 'Hexa Truck Sim', 'com.hexa.truck', '530K', 'AdMob', '5M+'],
    [7, 'Hexa Bus Sim', 'com.hexa.bus', '260K', 'AdMob', '1M+'],
  ]
  await insert('master_data', props.map((p, i) => {
    const s = sellers[p[0]]
    return {
      id: `demo-md-${i + 1}`, company_id: cid(p[0]), date_of_lead_provided: '2026-10-15',
      lead_assigned_by: U.ba.name, provided_to: U.sdm.name, seller_name: s[0],
      inventory_type: s[1], app_type: s[2], domain_bundle_id: p[2], app_name: p[1],
      app_website: s[6], ads_txt_url: `${s[6]}/ads.txt`, developer_company_url: s[6],
      publisher_country: s[3], dau: p[3], mediation: p[4], sdk_adapters: 'Latest',
      top_3_countries: 'US, GB, IN', in_app_purchase: 'Yes', contains_ads: 'Yes',
      category: s[4], active_status: 'Active', installs: p[5], tier: s[5], rating: '4.3',
      reviews: '12K', content_rating: 'Everyone', using_gam: i % 3 ? 'Yes' : 'No',
      upload_batch_id: 'demo-batch-1', created_by_id: U.ba.id, created_by_name: U.ba.name,
    }
  }))

  // Leads from the engaged companies (index 0,1,3,4,6)
  const leadDefs = [
    [0, 'Contacted', 'Outbound'], [1, 'Qualified', 'Inbound'], [3, 'Qualified', 'Outbound'],
    [4, 'New', 'Inbound'], [6, 'Converted', 'Outbound'],
  ]
  await insert('leads', leadDefs.map(([ci, status, channel], i) => {
    const s = sellers[ci]
    return {
      id: `demo-lead-${i + 1}`, company_id: cid(ci), seller_name: s[0], inventory_type: s[1],
      publisher_country: s[3], category: s[4], tier: s[5], app_website: s[6],
      status, channel, lead_source: channel, bd_function: i % 2 ? 'Calling' : 'Outreach',
      comment: 'Demo lead', date_of_lead_provided: '2026-10-15',
      sdm_user_id: U.sdm.id, sdm_user_name: U.sdm.name, sda_user_id: U.sdr.id, sda_user_name: U.sdr.name,
      ...own(U.sdr, 'SD'),
    }
  }))
  for (const [ci] of leadDefs) {
    const li = leadDefs.findIndex((l) => l[0] === ci) + 1
    await query('UPDATE companies SET lead_id = :l WHERE id = :c AND lead_id IS NULL', { l: `demo-lead-${li}`, c: cid(ci) })
  }
  await insert('lead_notes', [
    { id: 'demo-ln-1', lead_id: 'demo-lead-1', body: 'Sent intro email, waiting for reply.', created_by_id: U.sdr.id, created_by_name: U.sdr.name, created_by_team: 'SD' },
    { id: 'demo-ln-2', lead_id: 'demo-lead-2', body: 'Call went well. Interested in header bidding.', created_by_id: U.sdr.id, created_by_name: U.sdr.name, created_by_team: 'SD' },
  ])

  // Contacts
  const people = [
    ['Alex', 'Morgan', 'Head of Monetization', 0, 'Director'], ['Priya', 'Shah', 'Ad Ops Manager', 1, 'Manager'],
    ['Daniel', 'Cho', 'VP Revenue', 3, 'Director'], ['Marta', 'Keller', 'Ad Ops Lead', 4, 'Manager'],
    ['Sam', 'Reilly', 'Business Development', 6, 'Associate'], ['Jon', 'Park', 'Founder', 0, 'Stakeholder'],
  ]
  await insert('contacts', people.map((p, i) => ({
    id: `demo-ct-${i + 1}`, company_id: cid(p[3]), first_name: p[0], last_name: p[1], designation: p[2],
    email: `${p[0].toLowerCase()}.${p[1].toLowerCase()}@${sellers[p[3]][6].replace('https://', '')}`,
    linkedin_id: `https://linkedin.com/in/${p[0].toLowerCase()}${p[1].toLowerCase()}`,
    contact_no: `+1 555 01${10 + i}`, poc_country: sellers[p[3]][3], country_code: '+1',
    contact_category: i % 2 ? 'Generic' : 'Qualified', status: 'Active', seniority: p[4],
    department: i % 2 ? 'Ad Ops' : 'Business Development', ...own(U.sdr, 'SD'),
  })))

  // Accounts (lead converted)
  const accDefs = [
    [0, 'In Discussion'], [1, 'In Discussion'], [3, 'Gone cold'], [6, 'Live (Closed Won)'],
  ]
  await insert('accounts', accDefs.map(([ci, status], i) => ({
    id: `demo-acc-${i + 1}`, company_id: cid(ci), account_name: sellers[ci][0],
    legal_name: `${sellers[ci][0]} Pvt Ltd`, account_type: sellers[ci][1] === 'CTV' ? 'CTV/OTT Publisher' : 'App Publisher',
    status, country: sellers[ci][3], website: sellers[ci][6], source: 'from_lead',
    account_owner: U.am.name, account_owner_id: U.am.id, notes: 'Demo account', ...own(U.am, 'AM'),
  })))

  // Deals
  const dealDefs = [
    [1, 'Nimbus - Marketplace', 'In-discussion', 'MarketPlace', '$12,000'],
    [2, 'PixelForge - Platform', 'Lead - Assigned', 'Platform', '$8,500'],
    [3, 'StreamNest - Publishing', 'Gone Cold', 'Publishing', '$20,000'],
    [4, 'FitTrack - Marketplace', 'Won', 'MarketPlace', '$6,000'],
  ]
  await insert('deals', dealDefs.map((d, i) => ({
    id: `demo-deal-${i + 1}`, account_id: `demo-acc-${d[0]}`, account_name: accDefs[d[0] - 1] && sellers[accDefs[d[0] - 1][0]][0],
    deal_name: d[1], deal_owner_id: U.sdm.id, deal_owner_name: U.sdm.name, stage: d[2],
    deal_type: 'New', tapmind_solution: d[3], current_mrr: d[4], notes: 'Demo deal', ...own(U.sdm, 'SD'),
  })))

  // Meetings
  const when = (d, h) => `2026-11-${String(d).padStart(2, '0')} ${String(h).padStart(2, '0')}:00:00`
  await insert('meetings', [
    ['Intro call - Nimbus', 1, 'demo-lead-1', 'Intro Call', 'Meeting Link', 'Scheduled', when(8, 15)],
    ['Discovery - PixelForge', 2, 'demo-lead-2', 'Discovery', 'Meeting Link', 'Scheduled', when(10, 11)],
    ['Negotiation - FitTrack', 4, null, 'Negotiation', 'Calling', 'Completed', when(2, 16)],
    ['QBR - FitTrack', 4, null, 'QBR', 'F2F', 'Scheduled', when(20, 10)],
  ].map((m, i) => ({
    id: `demo-mt-${i + 1}`, title: m[0], account_id: `demo-acc-${m[1]}`, lead_id: m[2],
    deal_id: `demo-deal-${m[1]}`, meeting_type: m[3], meeting_variant: m[4],
    meeting_link: m[4] === 'Meeting Link' ? 'https://meet.example.com/demo' : null,
    status: m[5], date_time: m[6], owner_id: U.sdm.id, owner_name: U.sdm.name, ...own(U.sdm, 'SD'),
  })))
  await insert('meeting_assignees', [1, 2, 3, 4].map((n) => ({
    id: `demo-ma-${n}`, meeting_id: `demo-mt-${n}`, user_id: U.sdm.id, user_name: U.sdm.name, user_team: 'SD',
  })))
  await insert('meeting_notes', [{
    id: 'demo-mn-1', meeting_id: 'demo-mt-3', body: 'Agreed on rev share. IO to follow.',
    created_by_id: U.sdm.id, created_by_name: U.sdm.name, created_by_team: 'SD',
  }])

  // Insertion orders + live account for the won deal
  await insert('insertion_orders', [
    { id: 'demo-io-1', deal_id: 'demo-deal-4', account_id: 'demo-acc-4', version: 'V1.0', status: 'IO External Signed',
      offered_solution: 'MarketPlace', inventory_type: 'App', product_ad_format: 'Interstitial, Rewarded',
      publisher_properties: 'FitTrack Pro', deal_type: 'Rev Share', flight_start_date: '2026-11-01',
      flight_end_date: '2027-10-31', geography: 'Global', payment_terms: 'Net 30', payment_threshold: '$100', ...own(U.sdm, 'SD') },
    { id: 'demo-io-2', deal_id: 'demo-deal-1', account_id: 'demo-acc-1', version: 'V1.0', status: 'IO Internal Sent',
      offered_solution: 'MarketPlace', inventory_type: 'App', product_ad_format: 'Banner',
      publisher_properties: 'Nimbus Raiders', deal_type: 'Rev Share', geography: 'US', payment_terms: 'Net 45', ...own(U.sdm, 'SD') },
  ])
  await insert('live_accounts', [{
    id: 'demo-live-1', account_id: 'demo-acc-4', deal_id: 'demo-deal-4', account_name: 'FitTrack Apps',
    status: 'Active', live_date: '2026-11-03', account_manager: U.am.name, current_mrr: '$6,000',
    renewal_date: '2027-11-03', onboarding_stage: 'Integration', notes: 'Demo live account', ...own(U.am, 'AM'),
  }])

  // Activity trail
  const acts = [
    ['Company', cid(0), sellers[0][0], 'created', 'Created from master data upload', U.ba],
    ['Leads', 'demo-lead-1', 'Nimbus Gaming Studios', 'converted', 'Company converted to lead', U.sdr],
    ['Accounts', 'demo-acc-1', 'Nimbus Gaming Studios', 'converted', 'Lead converted to account', U.sdr],
    ['Deals', 'demo-deal-4', 'FitTrack - Marketplace', 'stage changed', 'In-discussion → Won', U.sdm],
    ['Live Accounts', 'demo-live-1', 'FitTrack Apps', 'created', 'Auto-created on Deal Won', U.sdm],
  ]
  await insert('activities', acts.map((a, i) => ({
    id: `demo-act-${i + 1}`, module: a[0], record_id: a[1], record_label: a[2], action: a[3],
    detail: a[4], actor: a[5].name, actor_id: a[5].id,
  })))

  console.log('Done. Demo records all use ids starting with "demo-".')
  process.exit(0)
}

main().catch((err) => {
  console.error('demo seed failed:', err.message)
  process.exit(1)
})
