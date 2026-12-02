import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'
import { todayIST, weekdayIST, remainingWorkingDaysThisWeekIST, nextMondayIST, mondayOfWeek } from '../utils/ist.js'
import { splitDistinctValues, NUMERIC_FILTER_COLUMNS, numericOperatorClause, findTop10Request } from './masterController.js'
import { cached, invalidate, mapLimit } from '../utils/cache.js'
import { searchCondition } from '../utils/search.js'
import { ensureSchemaFeatures } from '../utils/schemaFeatures.js'
import { facetStoreReady, readFacet, syncFacets } from '../services/facetStore.js'

const FACET_TTL_MS = 10 * 60 * 1000
const FACET_CONCURRENCY = 3

const DAILY_COUNT = 120
const WEEKLY_MULTIPLIER = 5
const WEEKLY_SET_DAYS = ['Mon', 'Tue', 'Wed']

// Every Strategy filter is multi-select — `toArray` accepts either an array
// (the normal shape sent by the frontend) or a lone string (back-compat with
// anything still sending the old single-value shape) and always returns an
// array, empty meaning "no restriction on this field" (nothing selected).
function toArray(v) {
  if (Array.isArray(v)) return v.filter((x) => x !== '' && x != null)
  if (v === undefined || v === null || v === '') return []
  return [v]
}

/** `column IN (...)` across every selected value — used for exact-match
 * fields sourced from a distinct-values facet list. */
function addIn(parts, params, column, rawValues, prefix) {
  const arr = toArray(rawValues)
  if (!arr.length) return
  const placeholders = arr.map((_, i) => `:${prefix}${i}`)
  arr.forEach((v, i) => { params[`${prefix}${i}`] = v })
  parts.push(`${column} IN (${placeholders.join(',')})`)
}

/** `(column LIKE ? OR column LIKE ? ...)` — used for comma-joined columns
 * (gam_partner, sdk_adapters, top_3_countries) whose facet list is split
 * into individual values, and free-typed-URL-ish columns (domain/bundle,
 * website, ads.txt URL, developer URL) where a substring match is more
 * useful than an exact one. */
function addLikeOr(parts, params, column, rawValues, prefix) {
  const arr = toArray(rawValues)
  if (!arr.length) return
  const ors = arr.map((_, i) => `${column} LIKE :${prefix}${i}`)
  arr.forEach((v, i) => { params[`${prefix}${i}`] = `%${v}%` })
  parts.push(`(${ors.join(' OR ')})`)
}

/** Same as addIn/addLikeOr but wrapped in an EXISTS against master_data —
 * every Master Data column is filterable this way (a company can have
 * several property rows; matching ANY row's value is enough). */
function addMdExists(parts, params, field, rawValues, prefix, mode = 'in') {
  const arr = toArray(rawValues)
  if (!arr.length) return
  if (mode === 'like') {
    const ors = arr.map((_, i) => `m.${field} LIKE :${prefix}${i}`)
    arr.forEach((v, i) => { params[`${prefix}${i}`] = `%${v}%` })
    parts.push(`EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id AND (${ors.join(' OR ')}))`)
  } else {
    const placeholders = arr.map((_, i) => `:${prefix}${i}`)
    arr.forEach((v, i) => { params[`${prefix}${i}`] = v })
    parts.push(`EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id AND m.${field} IN (${placeholders.join(',')}))`)
  }
}

/** Same shape as the Master Data/Company numeric-operator filter (DAU, MAU,
 * Last 30 Days Download, LifeTime Installs, Rating), wrapped in an EXISTS
 * against master_data — matching ANY of a company's property rows is
 * enough, same rule as addMdExists. */
function addMdNumeric(parts, params, column, op, rawValue, rawValue2, prefix) {
  const clause = numericOperatorClause('m', column, op, rawValue, rawValue2)
  if (!clause) return
  // numericOperatorClause returns " AND (...)" meant to follow a WHERE —
  // strip the leading " AND " since this is wrapped in its own EXISTS.
  parts.push(`EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id ${clause})`)
}

/** Same idea, wrapped in an EXISTS against contacts. */
function addContactExists(parts, params, field, rawValues, prefix, mode = 'in') {
  const arr = toArray(rawValues)
  if (!arr.length) return
  if (mode === 'like') {
    const ors = arr.map((_, i) => `ct.${field} LIKE :${prefix}${i}`)
    arr.forEach((v, i) => { params[`${prefix}${i}`] = `%${v}%` })
    parts.push(`EXISTS (SELECT 1 FROM contacts ct WHERE ct.company_id = c.id AND (${ors.join(' OR ')}))`)
  } else {
    const placeholders = arr.map((_, i) => `:${prefix}${i}`)
    arr.forEach((v, i) => { params[`${prefix}${i}`] = v })
    parts.push(`EXISTS (SELECT 1 FROM contacts ct WHERE ct.company_id = c.id AND ct.${field} IN (${placeholders.join(',')}))`)
  }
}

function buildCompanyFilterWhere(filters = {}, currentUserId = null) {
  // A company currently converted to a Lead is out of the Strategy pool —
  // it's in the sales pipeline now, not raw prospect data. Checked via
  // status (not lead_id) because a company can be converted more than once
  // over its lifetime — if its Lead is later ReOpened, status resets to
  // 'Active' and it becomes eligible again even though lead_id is still set
  // from that earlier conversion. Always applied, not a user-choosable filter.
  const parts = ["c.status <> 'Converted to Lead'"]
  const params = {}

  // Once a company lands in someone else's Strategy download, it's held for
  // them for 14 days — excluded from everyone else's matches/downloads until
  // the claim expires. The claiming user still sees it themselves (e.g. a
  // re-download of the same strategy), so this only excludes OTHER people's
  // active claims, never the current user's own.
  if (currentUserId) {
    parts.push(`NOT EXISTS (
      SELECT 1 FROM strategy_company_claims scc
      WHERE scc.company_id = c.id AND scc.claimed_by_id <> :claimUid AND scc.expires_at > NOW()
    )`)
    params.claimUid = currentUserId
  }

  // Same search scope as Company module — each side resolved once via its
  // full-text index (see utils/search.js), not a per-company EXISTS scan.
  if (filters.q) {
    const q = filters.q
    const companySide = searchCondition({
      index: 'ft_companies_search', matchCols: 'c.seller_name, c.id, c.category',
      likeCols: ['c.seller_name', 'c.id', 'c.category'], q, params, key: 'qc',
    })
    const contactSide = searchCondition({
      index: 'ft_contacts_search',
      matchCols: 'ct.first_name, ct.last_name, ct.email, ct.contact_no, ct.designation, ct.linkedin_id',
      likeCols: ['ct.first_name', 'ct.last_name', 'ct.email', 'ct.contact_no'], q, params, key: 'qct',
    })
    const propertySide = searchCondition({
      index: 'ft_md_search',
      matchCols: 'm.seller_name, m.app_name, m.domain_bundle_id, m.company_id, m.category, m.gam_partner',
      likeCols: ['m.app_name', 'm.domain_bundle_id'], q, params, key: 'qm',
    })
    parts.push(`(
      ${companySide}
      OR c.id IN (SELECT ct.company_id FROM contacts ct WHERE ${contactSide})
      OR c.id IN (SELECT m.company_id FROM master_data m WHERE ${propertySide})
    )`)
  }
  if (filters.contact) {
    parts.push(`c.id IN (SELECT ct.company_id FROM contacts ct WHERE ${searchCondition({
      index: 'ft_contacts_search',
      matchCols: 'ct.first_name, ct.last_name, ct.email, ct.contact_no, ct.designation, ct.linkedin_id',
      likeCols: ['ct.first_name', 'ct.last_name', 'ct.email', 'ct.contact_no'], q: filters.contact, params, key: 'contact',
    })})`)
  }

  // Company fields
  addIn(parts, params, 'c.id', filters.companyId, 'companyId')
  addIn(parts, params, 'c.inventory_type', filters.inventoryType, 'inventoryType')
  addIn(parts, params, 'c.app_type', filters.appType, 'appType')
  addLikeOr(parts, params, 'c.gam_partner', filters.gamPartner, 'gamPartner')
  addIn(parts, params, 'c.publisher_country', filters.country, 'country')
  addIn(parts, params, 'c.tier', filters.tier, 'tier')
  addIn(parts, params, 'c.status', filters.status, 'status')
  addIn(parts, params, 'c.category', filters.companyCategory || filters.category, 'companyCategory')
  addLikeOr(parts, params, 'c.app_website', filters.website, 'website')

  // Contact / POC fields
  addContactExists(parts, params, 'id', filters.contactId, 'contactId')
  addContactExists(parts, params, 'contact_category', filters.contactCategory, 'contactCategory')
  addContactExists(parts, params, 'poc_country', filters.pocCountry, 'pocCountry')
  addContactExists(parts, params, 'designation', filters.designation, 'designation', 'like')

  // Master Data fields — every column on the master_data table is filterable
  addMdExists(parts, params, 'app_name', filters.appName, 'appName')
  addMdExists(parts, params, 'domain_bundle_id', filters.domainBundleId, 'domainBundleId', 'like')
  // dau/mau/last30DaysDownloads/installs/rating are numeric-operator filters
  // (Equals/Greater Than/Between/Top 10), same as Master Data and Company —
  // see NUMERIC_FILTER_COLUMNS, applied via addMdNumeric below, not addMdExists.
  for (const [param, column] of Object.entries(NUMERIC_FILTER_COLUMNS)) {
    addMdNumeric(parts, params, column, filters[`${param}Op`], filters[`${param}Value`], filters[`${param}Value2`], param)
  }
  addMdExists(parts, params, 'mediation', filters.mediation, 'mediation')
  addMdExists(parts, params, 'sdk_adapters', filters.sdkAdapters, 'sdkAdapters', 'like')
  addMdExists(parts, params, 'lead_assigned_by', filters.leadAssignedBy, 'leadAssignedBy')
  addMdExists(parts, params, 'provided_to', filters.providedTo, 'providedTo')
  addMdExists(parts, params, 'ads_txt_url', filters.adsTxtUrl, 'adsTxtUrl', 'like')
  addMdExists(parts, params, 'developer_company_url', filters.developerCompanyUrl, 'developerCompanyUrl', 'like')
  // "Top 3 Countries" — the per-property comma-joined field on Master Data
  // (e.g. "India, US, UAE"); split into individual values same as GAM
  // Partner / ThirdParty SDK.
  addMdExists(parts, params, 'top_3_countries', filters.top3Countries, 'top3Countries', 'like')
  addMdExists(parts, params, 'in_app_purchase', filters.inAppPurchase, 'inAppPurchase')
  addMdExists(parts, params, 'contains_ads', filters.containsAds, 'containsAds')
  addMdExists(parts, params, 'active_status', filters.activeStatus, 'activeStatus')
  addMdExists(parts, params, 'reviews', filters.reviews, 'reviews')
  addMdExists(parts, params, 'content_rating', filters.contentRating, 'contentRating')
  addMdExists(parts, params, 'using_gam', filters.usingGam, 'usingGam')

  // Date of Lead Provided — a range, not a multi-select (individual dates
  // would make an unusable checkbox list).
  if (filters.dateOfLeadProvidedFrom) {
    parts.push(`EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id AND m.date_of_lead_provided >= :dolpFrom)`)
    params.dolpFrom = filters.dateOfLeadProvidedFrom
  }
  if (filters.dateOfLeadProvidedTo) {
    parts.push(`EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id AND m.date_of_lead_provided <= :dolpTo)`)
    params.dolpTo = filters.dateOfLeadProvidedTo
  }

  return { where: ` WHERE ${parts.join(' AND ')}`, params }
}

// Shared per-company enrichment columns (latest property's app-level fields)
// used both to preview/filter matches and to build the actual downloaded set.
const ENRICHED_COMPANY_SELECT = `c.*,
  (SELECT COUNT(*) FROM contacts ct WHERE ct.company_id = c.id) AS contact_count,
  (SELECT COUNT(*) FROM master_data m WHERE m.company_id = c.id) AS property_count,
  (SELECT m.app_name FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS app_name,
  (SELECT m.domain_bundle_id FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS domain_bundle_id,
  (SELECT m.dau FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS dau,
  (SELECT m.mau FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS mau,
  (SELECT m.mediation FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS mediation,
  (SELECT m.sdk_adapters FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS sdk_adapters,
  (SELECT m.installs FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS installs,
  (SELECT m.rating FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS rating,
  (SELECT m.lead_assigned_by FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS lead_assigned_by,
  (SELECT m.provided_to FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS provided_to,
  (SELECT m.ads_txt_url FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS ads_txt_url,
  (SELECT m.developer_company_url FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS md_developer_company_url,
  (SELECT m.last_30_days_downloads FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_30_days_downloads,
  (SELECT m.top_3_countries FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS top_3_countries,
  (SELECT m.in_app_purchase FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS in_app_purchase,
  (SELECT m.contains_ads FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS contains_ads,
  (SELECT m.active_status FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS md_active_status,
  (SELECT m.reviews FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS reviews,
  (SELECT m.content_rating FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS content_rating,
  (SELECT m.using_gam FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS using_gam,
  (SELECT m.date_of_lead_provided FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS date_of_lead_provided`

export async function loadStrategyFacets() {
  // Distinct-value lists come from the precomputed facet_values table when
  // it exists (services/facetStore.js); otherwise the original live query.
  const useStore = facetStoreReady()
  const F = (source, column, limit, sql) => (useStore ? () => readFacet(source, column, limit) : () => query(sql))
  const [
    inventoryTypes, countries, tiers, statuses, categories, pocCountries, designations, companies,
    appNames, mediations, sdkAdapters, daus, maus, installsList, ratings,
    domainBundleIds, websites, contacts, appTypes, gamPartners,
    leadAssignedBys, providedTos, adsTxtUrls, developerCompanyUrls, last30DaysDownloadsList,
    top3CountriesRaw, inAppPurchases, containsAdsList, activeStatuses, reviewsList, contentRatings, usingGams,
  ] = await mapLimit([
    F('companies', 'inventory_type', 5000, `SELECT DISTINCT inventory_type AS v FROM companies WHERE inventory_type IS NOT NULL AND inventory_type <> '' ORDER BY v`),
    F('companies', 'publisher_country', 5000, `SELECT DISTINCT publisher_country AS v FROM companies WHERE publisher_country IS NOT NULL AND publisher_country <> '' ORDER BY v`),
    F('companies', 'tier', 5000, `SELECT DISTINCT tier AS v FROM companies WHERE tier IS NOT NULL AND tier <> '' ORDER BY v`),
    F('companies', 'status', 5000, `SELECT DISTINCT status AS v FROM companies WHERE status IS NOT NULL ORDER BY v`),
    F('companies', 'category', 5000, `SELECT DISTINCT category AS v FROM companies WHERE category IS NOT NULL AND category <> '' ORDER BY v`),
    F('contacts', 'poc_country', 5000, `SELECT DISTINCT poc_country AS v FROM contacts WHERE poc_country IS NOT NULL AND poc_country <> '' AND poc_country <> 'NA' ORDER BY v`),
    F('contacts', 'designation', 100, `SELECT DISTINCT designation AS v FROM contacts WHERE designation IS NOT NULL AND designation <> '' ORDER BY v LIMIT 100`),
    () => query(`SELECT id, seller_name FROM companies ORDER BY seller_name ASC LIMIT 2000`),
    F('md', 'app_name', 200, `SELECT DISTINCT app_name AS v FROM master_data WHERE app_name IS NOT NULL AND app_name <> '' ORDER BY v LIMIT 200`),
    F('md', 'mediation', 100, `SELECT DISTINCT mediation AS v FROM master_data WHERE mediation IS NOT NULL AND mediation <> '' ORDER BY v LIMIT 100`),
    F('md', 'sdk_adapters', 300, `SELECT DISTINCT sdk_adapters AS v FROM master_data WHERE sdk_adapters IS NOT NULL AND sdk_adapters <> '' LIMIT 300`),
    F('md', 'dau', 100, `SELECT DISTINCT dau AS v FROM master_data WHERE dau IS NOT NULL AND dau <> '' ORDER BY v LIMIT 100`),
    F('md', 'mau', 100, `SELECT DISTINCT mau AS v FROM master_data WHERE mau IS NOT NULL AND mau <> '' ORDER BY v LIMIT 100`),
    F('md', 'installs', 100, `SELECT DISTINCT installs AS v FROM master_data WHERE installs IS NOT NULL AND installs <> '' ORDER BY v LIMIT 100`),
    F('md', 'rating', 100, `SELECT DISTINCT rating AS v FROM master_data WHERE rating IS NOT NULL AND rating <> '' ORDER BY v LIMIT 100`),
    F('md', 'domain_bundle_id', 300, `SELECT DISTINCT domain_bundle_id AS v FROM master_data WHERE domain_bundle_id IS NOT NULL AND domain_bundle_id <> '' ORDER BY v LIMIT 300`),
    F('companies', 'app_website', 300, `SELECT DISTINCT app_website AS v FROM companies WHERE app_website IS NOT NULL AND app_website <> '' ORDER BY v LIMIT 300`),
    () => query(`SELECT id, first_name, last_name, email FROM contacts ORDER BY first_name ASC LIMIT 2000`),
    F('companies', 'app_type', 5000, `SELECT DISTINCT app_type AS v FROM companies WHERE app_type IS NOT NULL AND app_type <> '' ORDER BY v`),
    F('companies', 'gam_partner', 300, `SELECT DISTINCT gam_partner AS v FROM companies WHERE gam_partner IS NOT NULL AND gam_partner <> '' LIMIT 300`),
    F('md', 'lead_assigned_by', 200, `SELECT DISTINCT lead_assigned_by AS v FROM master_data WHERE lead_assigned_by IS NOT NULL AND lead_assigned_by <> '' ORDER BY v LIMIT 200`),
    F('md', 'provided_to', 200, `SELECT DISTINCT provided_to AS v FROM master_data WHERE provided_to IS NOT NULL AND provided_to <> '' ORDER BY v LIMIT 200`),
    F('md', 'ads_txt_url', 300, `SELECT DISTINCT ads_txt_url AS v FROM master_data WHERE ads_txt_url IS NOT NULL AND ads_txt_url <> '' ORDER BY v LIMIT 300`),
    F('md', 'developer_company_url', 300, `SELECT DISTINCT developer_company_url AS v FROM master_data WHERE developer_company_url IS NOT NULL AND developer_company_url <> '' ORDER BY v LIMIT 300`),
    F('md', 'last_30_days_downloads', 100, `SELECT DISTINCT last_30_days_downloads AS v FROM master_data WHERE last_30_days_downloads IS NOT NULL AND last_30_days_downloads <> '' ORDER BY v LIMIT 100`),
    F('md', 'top_3_countries', 300, `SELECT DISTINCT top_3_countries AS v FROM master_data WHERE top_3_countries IS NOT NULL AND top_3_countries <> '' LIMIT 300`),
    F('md', 'in_app_purchase', 20, `SELECT DISTINCT in_app_purchase AS v FROM master_data WHERE in_app_purchase IS NOT NULL AND in_app_purchase <> '' ORDER BY v LIMIT 20`),
    F('md', 'contains_ads', 20, `SELECT DISTINCT contains_ads AS v FROM master_data WHERE contains_ads IS NOT NULL AND contains_ads <> '' ORDER BY v LIMIT 20`),
    F('md', 'active_status', 50, `SELECT DISTINCT active_status AS v FROM master_data WHERE active_status IS NOT NULL AND active_status <> '' ORDER BY v LIMIT 50`),
    F('md', 'reviews', 100, `SELECT DISTINCT reviews AS v FROM master_data WHERE reviews IS NOT NULL AND reviews <> '' ORDER BY v LIMIT 100`),
    F('md', 'content_rating', 50, `SELECT DISTINCT content_rating AS v FROM master_data WHERE content_rating IS NOT NULL AND content_rating <> '' ORDER BY v LIMIT 50`),
    F('md', 'using_gam', 20, `SELECT DISTINCT using_gam AS v FROM master_data WHERE using_gam IS NOT NULL AND using_gam <> '' ORDER BY v LIMIT 20`),
  ], FACET_CONCURRENCY, (run) => run())
  return {
    inventoryTypes: inventoryTypes.map((r) => r.v),
    appTypes: appTypes.map((r) => r.v),
    gamPartners: splitDistinctValues(gamPartners),
    countries: countries.map((r) => r.v),
    tiers: tiers.map((r) => r.v),
    statuses: statuses.map((r) => r.v),
    categories: categories.map((r) => r.v),
    contactCategories: ['Qualified', 'Generic'],
    pocCountries: pocCountries.map((r) => r.v).filter((v) => v !== 'NA'),
    designations: designations.map((r) => r.v),
    companies: companies.map((r) => ({ value: r.id, label: r.seller_name })),
    appNames: appNames.map((r) => r.v),
    mediations: mediations.map((r) => r.v),
    sdkAdapters: splitDistinctValues(sdkAdapters),
    daus: daus.map((r) => r.v),
    maus: maus.map((r) => r.v),
    installsList: installsList.map((r) => r.v),
    ratings: ratings.map((r) => r.v),
    domainBundleIds: domainBundleIds.map((r) => r.v),
    websites: websites.map((r) => r.v),
    contacts: contacts.map((r) => ({
      value: r.id,
      label: `${r.first_name || ''}${r.last_name ? ` ${r.last_name}` : ''}${r.email ? ` — ${r.email}` : ''}`.trim(),
    })),
    leadAssignedBys: leadAssignedBys.map((r) => r.v),
    providedTos: providedTos.map((r) => r.v),
    adsTxtUrls: adsTxtUrls.map((r) => r.v),
    developerCompanyUrls: developerCompanyUrls.map((r) => r.v),
    last30DaysDownloadsList: last30DaysDownloadsList.map((r) => r.v),
    top3Countries: splitDistinctValues(top3CountriesRaw),
    inAppPurchases: inAppPurchases.map((r) => r.v),
    containsAdsList: containsAdsList.map((r) => r.v),
    activeStatuses: activeStatuses.map((r) => r.v),
    reviewsList: reviewsList.map((r) => r.v),
    contentRatings: contentRatings.map((r) => r.v),
    usingGams: usingGams.map((r) => r.v),
  }
}

async function countCompaniesByFilters(filters, currentUserId = null) {
  const { where, params } = buildCompanyFilterWhere(filters, currentUserId)
  const countRows = await query(`SELECT COUNT(*) AS total FROM companies c ${where}`, params)
  return Number(countRows[0]?.total || 0)
}

/** Live, always-available view of which companies currently match a
 * strategy's filters — used by the list table and the View page so a
 * strategy's data is visible the moment it's created, independent of the
 * daily/weekly download cycle (Download only affects the CSV + quota, not
 * whether you can see what's in it). */
async function findCompaniesByFilters(filters, { limit = 200, currentUserId = null } = {}) {
  const { where, params } = buildCompanyFilterWhere(filters, currentUserId)
  const matchCount = await countCompaniesByFilters(filters, currentUserId)
  // "Top 10" replaces the normal recency sort with "the 10 highest values of
  // this column, across this company's latest property row" — same override
  // rule as Master Data/Company, see findTop10Request.
  const top10 = findTop10Request(filters)
  const orderClause = top10
    ? `ORDER BY CAST(REPLACE((SELECT m.${top10.column} FROM master_data m WHERE m.company_id = c.id ORDER BY m.created_at DESC LIMIT 1), ',', '') AS DECIMAL(20,4)) DESC`
    : 'ORDER BY c.created_at DESC'
  const limitClause = top10 ? 'LIMIT 10' : `LIMIT ${Number(limit)}`
  const rows = await query(
    `SELECT ${ENRICHED_COMPANY_SELECT} FROM companies c ${where} ${orderClause} ${limitClause}`,
    params
  )
  return { rows, matchCount }
}

/** Picks `count` companies matching the strategy's filters — half the most
 * recently uploaded matches ("new"), half a random sample of the rest
 * ("old"), same "new + old randomised" rule used by the POC delivery module.
 * Unlike POC, Strategy has no cross-download dedup — a company can appear in
 * more than one strategy's download, or in the same strategy's next cycle. */
async function selectCompaniesForStrategy(filters, count, currentUserId = null) {
  if (count <= 0) return []
  const { where, params } = buildCompanyFilterWhere(filters, currentUserId)
  const half = Math.ceil(count / 2)

  const newest = await query(
    `SELECT ${ENRICHED_COMPANY_SELECT} FROM companies c ${where} ORDER BY c.created_at DESC LIMIT ${half}`,
    params
  )
  const picked = [...newest]

  const remaining = count - picked.length
  if (remaining > 0) {
    const excludeIds = picked.map((c) => c.id)
    let excludeClause = ''
    const params2 = { ...params }
    if (excludeIds.length) {
      excludeClause = `AND c.id NOT IN (${excludeIds.map((_, i) => `:ex${i}`).join(',')})`
      excludeIds.forEach((id, i) => { params2[`ex${i}`] = id })
    }
    // Pick the random ids first (cheap), THEN build the ~20-column enriched
    // rows only for those — previously every matching company was enriched
    // just to be shuffled and mostly thrown away.
    const randomIds = await query(
      `SELECT c.id FROM companies c ${where} ${excludeClause} ORDER BY RAND() LIMIT ${remaining}`,
      params2
    )
    if (randomIds.length) {
      const idParams = Object.fromEntries(randomIds.map((r, i) => [`rid${i}`, r.id]))
      const old = await query(
        `SELECT ${ENRICHED_COMPANY_SELECT} FROM companies c
         WHERE c.id IN (${randomIds.map((_, i) => `:rid${i}`).join(',')})`,
        idParams
      )
      picked.push(...old)
    }
  }
  return picked
}

// Every Master Data (+ a few Company) column available on a matched company
// row, ALWAYS exported in full — regardless of which filters were actually
// used to narrow the result set. Filtering on just Tier, say, doesn't mean
// the download should only contain a Tier column; the filters pick WHICH
// companies match, not which columns are worth seeing about them.
const ALL_COMPANY_COLUMNS = [
  { header: 'Inventory', get: (c) => c.inventory_type },
  { header: 'OS Type', get: (c) => c.app_type },
  { header: 'GAM Partner', get: (c) => c.gam_partner },
  { header: 'HQ Country', get: (c) => c.publisher_country },
  { header: 'Tier', get: (c) => c.tier },
  { header: 'Category', get: (c) => c.category },
  { header: 'Status', get: (c) => c.status },
  { header: 'App Name', get: (c) => c.app_name },
  { header: 'Domain / Bundle', get: (c) => c.domain_bundle_id },
  { header: 'DAU', get: (c) => c.dau },
  { header: 'MAU', get: (c) => c.mau },
  { header: 'Mediation Platform', get: (c) => c.mediation },
  { header: 'ThirdParty SDK', get: (c) => c.sdk_adapters },
  { header: 'LifeTime Installs', get: (c) => c.installs },
  { header: 'Rating', get: (c) => c.rating },
  { header: 'Website', get: (c) => c.app_website },
  { header: 'Lead Assigned By', get: (c) => c.lead_assigned_by },
  { header: 'Provided To', get: (c) => c.provided_to },
  { header: 'Ads.txt URL', get: (c) => c.ads_txt_url },
  { header: 'Developer Company URL', get: (c) => c.md_developer_company_url },
  { header: 'Last 30 Days Downloads', get: (c) => c.last_30_days_downloads },
  { header: 'Top 3 Countries', get: (c) => c.top_3_countries },
  { header: 'In-App Purchase', get: (c) => c.in_app_purchase },
  { header: 'Contains Ads', get: (c) => c.contains_ads },
  { header: 'Active Status', get: (c) => c.md_active_status },
  { header: 'Reviews', get: (c) => c.reviews },
  { header: 'Content Rating', get: (c) => c.content_rating },
  { header: 'Using GAM', get: (c) => c.using_gam },
  { header: 'Date of Lead Provided', get: (c) => c.date_of_lead_provided },
  { header: 'POC Country', get: (_c, ct) => ct?.poc_country },
  { header: 'Contact Category', get: (_c, ct) => ct?.contact_category },
  { header: 'Designation', get: (_c, ct) => ct?.designation },
]

function buildCsvFromPayload(exportPayload, strategyName) {
  const name = strategyName || exportPayload.strategyName || ''

  const columns = [
    { header: 'Strategy Name', get: () => name },
    { header: 'Company ID', get: (c) => c.id },
    { header: 'Seller Name', get: (c) => c.seller_name },
    ...ALL_COMPANY_COLUMNS,
  ]
  columns.push(
    { header: 'Contact Name', get: (_c, ct) => (ct ? `${ct.first_name || ''} ${ct.last_name || ''}`.trim() : '') },
    { header: 'Email', get: (_c, ct) => ct?.email },
    { header: 'Phone', get: (_c, ct) => ct?.contact_no },
    { header: 'LinkedIn', get: (_c, ct) => ct?.linkedin_id },
  )

  const esc = (v) => {
    const s = v == null ? '' : String(v)
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  const lines = [columns.map((col) => esc(col.header)).join(',')]
  for (const c of exportPayload.companies || []) {
    const cts = c.contacts?.length ? c.contacts : [null]
    for (const ct of cts) {
      lines.push(columns.map((col) => esc(col.get(c, ct))).join(','))
    }
  }
  return lines.join('\n')
}

// Multi-select fields are passed through as-is (arrays) — toArray() in
// buildCompanyFilterWhere is what actually normalizes shape, this just
// whitelists which keys a client is allowed to set.
function normalizeFilters(raw = {}) {
  const numeric = {}
  for (const param of Object.keys(NUMERIC_FILTER_COLUMNS)) {
    numeric[`${param}Op`] = raw[`${param}Op`]
    numeric[`${param}Value`] = raw[`${param}Value`]
    numeric[`${param}Value2`] = raw[`${param}Value2`]
  }
  return {
    q: raw.q || undefined,
    contact: raw.contact || undefined,
    companyId: raw.companyId,
    contactId: raw.contactId,
    contactCategory: raw.contactCategory,
    pocCountry: raw.pocCountry,
    designation: raw.designation,
    companyCategory: raw.companyCategory || raw.category,
    inventoryType: raw.inventoryType,
    appType: raw.appType,
    gamPartner: raw.gamPartner,
    country: raw.country,
    tier: raw.tier,
    status: raw.status,
    appName: raw.appName,
    domainBundleId: raw.domainBundleId,
    ...numeric,
    mediation: raw.mediation,
    sdkAdapters: raw.sdkAdapters,
    website: raw.website,
    leadAssignedBy: raw.leadAssignedBy,
    providedTo: raw.providedTo,
    adsTxtUrl: raw.adsTxtUrl,
    developerCompanyUrl: raw.developerCompanyUrl,
    top3Countries: raw.top3Countries,
    inAppPurchase: raw.inAppPurchase,
    containsAds: raw.containsAds,
    activeStatus: raw.activeStatus,
    reviews: raw.reviews,
    contentRating: raw.contentRating,
    usingGam: raw.usingGam,
    dateOfLeadProvidedFrom: raw.dateOfLeadProvidedFrom || undefined,
    dateOfLeadProvidedTo: raw.dateOfLeadProvidedTo || undefined,
  }
}

/** Computes the current daily/weekly cycle state for one strategy row —
 * whether it can still be edited, whether Download is available right now,
 * how many companies the next download would fetch, and (when locked) the
 * message to show the user. All timing is IST-based and derived live from
 * `last_download_date`/`cycle_monday` — no cron job needed, the lock simply
 * expires on its own once "today" rolls into a new day/week.
 *
 * `perUserCount` is the acting user's own total-sellers-permitted quota
 * (roles.data_count_per_user, falling back to DAILY_COUNT for any role that
 * hasn't had one configured) — the daily/weekly cadence structure stays the
 * same, but how much data a cycle actually unlocks is tied to what that
 * specific user is permitted, not a single number shared by everyone. */
function computeStrategyState(row, perUserCount = DAILY_COUNT) {
  const today = todayIST()
  const weeklyLocked = row.frequency === 'weekly' && row.cycle_monday === mondayOfWeek(today)
  const dailyDownloadedToday = row.frequency === 'daily' && row.last_download_date === today

  // Download is never blocked for daily — it can be re-downloaded any number
  // of times today. Edit, however, locks for the rest of today the moment a
  // daily download happens, reopening automatically tomorrow — the same
  // "already produced this cycle's data" rule as weekly, just scoped to a
  // day instead of a week.
  const canEdit = !weeklyLocked && !dailyDownloadedToday
  let canDownload = !weeklyLocked
  let downloadTarget = perUserCount
  let lockMessage = null

  if (weeklyLocked) {
    downloadTarget = 0
    lockMessage = `You've already downloaded this week's data for this strategy. It'll be available again next week, from ${nextMondayIST()}.`
  } else if (row.frequency === 'weekly') {
    const remainingDays = remainingWorkingDaysThisWeekIST()
    const excludeToday = row.last_download_date === today // already got a daily batch today before switching
    const days = Math.max(0, remainingDays - (excludeToday ? 1 : 0))
    downloadTarget = days * perUserCount
    if (days <= 0) {
      canDownload = false
      lockMessage = `No remaining working days left this week for this strategy — try again next week, from ${nextMondayIST()}.`
    }
  } else if (dailyDownloadedToday) {
    lockMessage = `Editing is locked until tomorrow — this strategy already has today's data downloaded. You can still download again today if needed.`
  }

  return { canEdit, canDownload, downloadTarget, lockMessage }
}

function canSetWeeklyToday() {
  return WEEKLY_SET_DAYS.includes(weekdayIST())
}

function serializeStrategyRow(row, perUserCount = DAILY_COUNT) {
  const state = computeStrategyState(row, perUserCount)
  return {
    ...row,
    filters: typeof row.filters_json === 'string' ? JSON.parse(row.filters_json) : row.filters_json,
    weeklyTarget: perUserCount * WEEKLY_MULTIPLIER,
    dailyTarget: perUserCount,
    ...state,
  }
}

export const listStrategies = asyncHandler(async (req, res) => {
  if (!can(req.user, 'strategies', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { q, exportedById, from, to } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (q) {
    where += ' AND (name LIKE :q OR exported_by_name LIKE :q)'
    params.q = `%${q}%`
  }
  if (exportedById) {
    where += ' AND exported_by_id = :exportedById'
    params.exportedById = exportedById
  }
  if (from) {
    where += ' AND created_at >= :from'
    params.from = from
  }
  if (to) {
    where += ' AND created_at <= :to'
    params.to = `${to} 23:59:59`
  }
  if (!req.user.isRoot && req.user.team !== 'BA') {
    where += ' AND exported_by_id = :uid'
    params.uid = req.user.id
  }

  const countRows = await query(`SELECT COUNT(*) AS total FROM strategies ${where}`, params)
  const total = countRows[0]?.total || 0
  const rows = await query(
    `SELECT id, name, filters_json, frequency, last_download_date, cycle_monday, company_count,
      exported_by_id, exported_by_name, exported_by_team, updated_by_name, updated_at, file_name, created_at
     FROM strategies ${where}
     ORDER BY created_at DESC
     LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )
  const exporters = await query(
    `SELECT DISTINCT exported_by_id AS id, exported_by_name AS name FROM strategies
     ${(!req.user.isRoot && req.user.team !== 'BA') ? 'WHERE exported_by_id = :uid' : ''}
     ORDER BY name`,
    (!req.user.isRoot && req.user.team !== 'BA') ? { uid: req.user.id } : {}
  )

  // Live match count per row — this is what's shown in the table, not the
  // downloaded count, so a strategy shows its company data the moment it's
  // created rather than only after a download happens.
  const withMatchCounts = await Promise.all(rows.map(async (row) => {
    const filters = typeof row.filters_json === 'string' ? JSON.parse(row.filters_json) : (row.filters_json || {})
    const matchCount = await countCompaniesByFilters(filters, req.user.id)
    return { ...row, matchCount }
  }))

  const perUserCount = req.user.dataCountPerUser || DAILY_COUNT
  res.json({
    data: withMatchCounts.map((row) => serializeStrategyRow(row, perUserCount)),
    facets: { exporters: exporters.map((e) => ({ value: e.id, label: e.name })) },
    ...paginationMeta(total, page, pageSize),
  })
})

export const getStrategy = asyncHandler(async (req, res) => {
  if (!can(req.user, 'strategies', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const rows = await query('SELECT * FROM strategies WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!rows.length) return res.status(404).json({ error: 'Strategy not found' })
  const s = rows[0]
  const filters = typeof s.filters_json === 'string' ? JSON.parse(s.filters_json) : (s.filters_json || {})

  // Live matches — always populated, independent of whether this strategy
  // has ever been downloaded, so filters/companies are visible immediately.
  const { rows: liveCompanies, matchCount } = await findCompaniesByFilters(filters, { limit: 200, currentUserId: req.user.id })
  if (liveCompanies.length) {
    const ids = liveCompanies.map((c) => c.id)
    const placeholders = ids.map((_, i) => `:id${i}`).join(',')
    const idParams = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
    const contacts = await query(
      `SELECT * FROM contacts WHERE company_id IN (${placeholders}) ORDER BY company_id, first_name`,
      idParams
    )
    for (const c of liveCompanies) c.contacts = contacts.filter((ct) => ct.company_id === c.id)
  }

  const strategy = {
    ...serializeStrategyRow({ ...s, matchCount }, req.user.dataCountPerUser || DAILY_COUNT),
    companyIds: typeof s.company_ids_json === 'string' ? JSON.parse(s.company_ids_json) : s.company_ids_json,
    exportPayload: typeof s.export_payload === 'string' ? JSON.parse(s.export_payload) : s.export_payload,
    liveCompanies,
    matchCount,
  }

  let activities = []
  if (req.user.isRoot || req.user.team === 'BA' || s.exported_by_id === req.user.id) {
    activities = await query(
      `SELECT * FROM activities WHERE module = 'Strategy' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
      { id: req.params.id }
    )
  }

  res.json({ strategy, activities })
})

function canManageStrategy(user, s) {
  return user.isRoot || user.team === 'BA' || s.exported_by_id === user.id
}

/** Creates a strategy definition (filters + name + frequency) only — no
 * company selection or file happens here. Data is only ever fetched from the
 * Download button in the saved-strategies table (see downloadStrategyData). */
export const createStrategy = asyncHandler(async (req, res) => {
  if (!can(req.user, 'strategies', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const { name, filters: rawFilters, frequency: rawFrequency } = req.body || {}
  const strategyName = String(name || '').trim()
  if (!strategyName) {
    return res.status(400).json({ error: 'Strategy name is required.' })
  }
  const frequency = rawFrequency === 'weekly' ? 'weekly' : 'daily'
  if (frequency === 'weekly' && !canSetWeeklyToday()) {
    return res.status(400).json({ error: `Weekly frequency can only be set Monday, Tuesday or Wednesday. Please try again on Monday / next cycle.` })
  }

  const filters = normalizeFilters(rawFilters)
  const strategyId = newId('TM-STR')
  await query(
    `INSERT INTO strategies (
      id, name, filters_json, frequency, company_ids_json, company_count, export_payload,
      exported_by_id, exported_by_name, exported_by_team, updated_by_id, updated_by_name
    ) VALUES (
      :id, :name, :filters, :frequency, '[]', 0, '{}',
      :uid, :uname, :team, :uid, :uname
    )`,
    {
      id: strategyId,
      name: strategyName,
      filters: JSON.stringify(filters),
      frequency,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Strategy', :rid, :label, 'created', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: strategyId,
      label: strategyName,
      detail: `${req.user.name} created strategy "${strategyName}" (${frequency})`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )

  res.status(201).json({ strategyId, message: `Strategy "${strategyName}" created. Download it from the table below.` })
})

/** Edits a strategy's filters/name/frequency — blocked once it's locked for
 * the current weekly cycle (see computeStrategyState). */
export const updateStrategy = asyncHandler(async (req, res) => {
  if (!can(req.user, 'strategies', 'edit') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const rows = await query('SELECT * FROM strategies WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!rows.length) return res.status(404).json({ error: 'Strategy not found' })
  const s = rows[0]
  if (!canManageStrategy(req.user, s)) return res.status(403).json({ error: 'Forbidden' })

  const state = computeStrategyState(s, req.user.dataCountPerUser || DAILY_COUNT)
  if (!state.canEdit) {
    return res.status(400).json({ error: state.lockMessage || "This strategy is locked until next week's cycle." })
  }

  const { name, filters: rawFilters, frequency: rawFrequency } = req.body || {}
  const strategyName = String(name || '').trim()
  if (!strategyName) return res.status(400).json({ error: 'Strategy name is required.' })
  const frequency = rawFrequency === 'weekly' ? 'weekly' : 'daily'
  if (frequency === 'weekly' && s.frequency !== 'weekly' && !canSetWeeklyToday()) {
    return res.status(400).json({ error: `Weekly frequency can only be set Monday, Tuesday or Wednesday. Please try again on Monday / next cycle.` })
  }

  const filters = normalizeFilters(rawFilters)
  await query(
    `UPDATE strategies SET name = :name, filters_json = :filters, frequency = :frequency,
      updated_by_id = :uid, updated_by_name = :uname
     WHERE id = :id`,
    { id: s.id, name: strategyName, filters: JSON.stringify(filters), frequency, uid: req.user.id, uname: req.user.name }
  )

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Strategy', :rid, :label, 'updated', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: s.id,
      label: strategyName,
      detail: `${req.user.name} updated strategy "${strategyName}" (frequency: ${frequency})`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )

  res.json({ message: `Strategy "${strategyName}" updated.` })
})

/** The only place company selection + the CSV actually happen. Gated by the
 * daily/weekly cycle rules in computeStrategyState — daily allows one
 * download per day, weekly allows one per week (prorated to the remaining
 * working days if switched mid-week from an already-downloaded daily). */
export const downloadStrategyData = asyncHandler(async (req, res) => {
  if (!can(req.user, 'strategies', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const rows = await query('SELECT * FROM strategies WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!rows.length) return res.status(404).json({ error: 'Strategy not found' })
  const s = rows[0]
  if (!canManageStrategy(req.user, s)) return res.status(403).json({ error: 'Forbidden' })

  const state = computeStrategyState(s, req.user.dataCountPerUser || DAILY_COUNT)
  if (!state.canDownload || state.downloadTarget <= 0) {
    return res.status(400).json({ error: state.lockMessage || 'Download is not available right now.' })
  }

  // Data lock: downloading (and thereby claiming) this data requires stating
  // what it's being used for — logged against every claim row and the
  // activity trail, so there's always an on-record reason for who holds
  // which company.
  const action = String(req.body?.action || '').trim()
  if (!action) {
    return res.status(400).json({ error: 'Please enter the action you’re taking with this data before downloading.' })
  }

  const filters = typeof s.filters_json === 'string' ? JSON.parse(s.filters_json) : (s.filters_json || {})
  const [companies, matchCount] = await Promise.all([
    selectCompaniesForStrategy(filters, state.downloadTarget, req.user.id),
    countCompaniesByFilters(filters, req.user.id),
  ])
  if (!companies.length) {
    return res.status(400).json({ error: 'No companies match the selected filters.' })
  }

  const ids = companies.map((c) => c.id)
  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const idParams = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  const contacts = await query(
    `SELECT * FROM contacts WHERE company_id IN (${placeholders}) ORDER BY company_id, first_name`,
    idParams
  )

  // Hold every downloaded company for this user for 14 days — excluded from
  // everyone else's matches/downloads (buildCompanyFilterWhere) until the
  // claim expires. Each download just inserts fresh claim rows; a company
  // can accumulate several claim rows from the same user over time (e.g.
  // re-downloaded across strategies) — harmless, since the exclusion check
  // only cares whether ANY of a company's active claims belong to someone
  // else, not how many rows exist.
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
  for (const company of companies) {
    await query(
      `INSERT INTO strategy_company_claims (id, company_id, strategy_id, claimed_by_id, claimed_by_name, action, expires_at)
       VALUES (:id, :companyId, :strategyId, :uid, :uname, :action, :expiresAt)`,
      { id: newId('CLAIM'), companyId: company.id, strategyId: s.id, uid: req.user.id, uname: req.user.name, action, expiresAt }
    )
  }

  const exportPayload = {
    strategyName: s.name,
    exportedAt: new Date().toISOString(),
    matchCount,
    frequency: s.frequency,
    downloadCount: ids.length,
    filters,
    companies: companies.map((c) => ({
      ...c,
      contacts: contacts.filter((ct) => ct.company_id === c.id),
    })),
  }

  const csv = buildCsvFromPayload(exportPayload, s.name)
  const fileName = `strategy-${String(s.name).replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40)}-${Date.now()}.csv`
  const today = todayIST()

  await query(
    `UPDATE strategies SET
      company_ids_json = :ids, company_count = :count, export_payload = :payload, file_name = :fileName,
      last_download_date = :today, cycle_monday = :monday
     WHERE id = :id`,
    {
      id: s.id,
      ids: JSON.stringify(ids),
      count: ids.length,
      payload: JSON.stringify(exportPayload),
      fileName,
      today,
      // Only a WEEKLY download stamps this week as consumed. A daily
      // download must leave cycle_monday untouched — otherwise switching
      // daily -> weekly later the same week would look like it was already
      // weekly-downloaded this week (false lock), defeating the prorated
      // top-up for a same-week daily -> weekly switch.
      monday: s.frequency === 'weekly' ? mondayOfWeek(today) : s.cycle_monday,
    }
  )

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Strategy', :rid, :label, 'exported', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: s.id,
      label: s.name,
      detail: `${req.user.name} downloaded strategy "${s.name}" — ${ids.length} of ${matchCount} filtered companies (${s.frequency}) — action: ${action}`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )

  res.status(200).json({
    fileName,
    csv,
    message: `Downloaded ${ids.length} of ${matchCount} matching companies for strategy "${s.name}".`,
  })
})

/** Live filter preview for the create/edit form — just a match count, no
 * company selection happens here (that's Download's job). POST + JSON body
 * (not GET + query string) specifically because filters are now arrays —
 * cleanly representable in JSON, awkward to round-trip through a query
 * string.
 *
 * Used to also rebuild loadStrategyFacets() (~30 parallel DISTINCT scans)
 * on every single call — and this fires on every filter click while
 * building/editing a strategy, so at real Master Data scale that was by far
 * the worst offender for the same "Failed to fetch under load" issue as
 * Master Data/Company's list facets. Filter options don't change per
 * keystroke, so they're now fetched once via GET /strategies/facets instead. */
export const previewStrategyCompanies = asyncHandler(async (req, res) => {
  if (!can(req.user, 'strategies', 'view') && !can(req.user, 'companies', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const filters = normalizeFilters(req.body?.filters || req.body || {})
  const matchCount = await countCompaniesByFilters(filters, req.user.id)
  const perUserCount = req.user.dataCountPerUser || DAILY_COUNT
  res.json({ matchCount, dailyTarget: perUserCount, weeklyTarget: perUserCount * WEEKLY_MULTIPLIER })
})

export const getStrategyFacets = asyncHandler(async (req, res) => {
  if (!can(req.user, 'strategies', 'view') && !can(req.user, 'companies', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  await ensureSchemaFeatures()
  if (req.query.fresh) {
    await syncFacets().catch(() => {})
    invalidate('facets:strategies')
  }
  res.json({ facets: await cached('facets:strategies', FACET_TTL_MS, loadStrategyFacets, { staleMs: 24 * 60 * 60 * 1000 }) })
})
