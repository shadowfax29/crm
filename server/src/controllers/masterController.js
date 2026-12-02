import multer from 'multer'
import XLSX from 'xlsx'
import { query } from '../config/db.js'
import { cached, invalidate, mapLimit } from '../utils/cache.js'
import { cachedCount } from '../utils/cachedCount.js'
import { ensureSchemaFeatures } from '../utils/schemaFeatures.js'
import { searchCondition } from '../utils/search.js'
import { facetStoreReady, readFacet, syncFacets } from '../services/facetStore.js'
import { companyTotalsReady } from '../services/companyTotals.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import {
  parseBaWorkbook, insertMasterData, TEMPLATE_HEADERS, parseCompanyUpdateWorkbook, updateMasterDataBulk,
  parseCompanyCreateWorkbook, insertCompanies, COMPANY_CREATE_TEMPLATE_HEADERS,
} from '../services/bulkUploadService.js'
import { computeEnrichedSnapshotsForCompanies, aggregateRows } from '../services/companyEnrichment.js'
import { newId } from '../utils/id.js'
import { parsePagination, paginationMeta, pageMeta } from '../utils/pagination.js'
import { buildErrorCsv } from '../utils/errorReport.js'

// Filter-option (facet) lists: cached and shared by every user, rebuilt with
// at most FACET_CONCURRENCY scans at a time — see buildMasterDataFacets.
const FACET_TTL_MS = 10 * 60 * 1000
const FACET_CONCURRENCY = 3
// After 10 min a facet list is refreshed in the background on next use while
// the previous one is served instantly — for up to a day.
const FACET_STALE_MS = 24 * 60 * 60 * 1000

// 15MB was sized for the old, smaller uploads — a real Master Data file with
// ~200k rows across ~30 columns comfortably exceeds that even as compressed
// .xlsx, so the upload would be rejected by multer before insertMasterData
// ever sees it. Raised with real headroom for that scale.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 80 * 1024 * 1024 } })
export const uploadMiddleware = upload.single('file')

// Caps how many rows' worth of activity-log entries go into one multi-row
// INSERT (bulk delete) — keeps a very large selection from building one
// enormous statement, without going back to one round trip per row.
const ACTIVITY_INSERT_BATCH_SIZE = 1000

/** Downloadable .xlsx with just the current bulk-upload header row, so the
 * template can never drift out of sync with what the parser actually expects. */
export const downloadMasterDataTemplate = asyncHandler(async (req, res) => {
  if (!can(req.user, 'masterData', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Master Data')
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', 'attachment; filename="TapMind-MasterData-Template.xlsx"')
  res.send(buffer)
})

/** After deleting some Master Data rows, checks which of their parent
 * Companies now have ZERO Master Data rows left and, for those only,
 * cascade-deletes the Company and everything wired to it — Contacts, and
 * (deliberately, per explicit confirmation — more destructive than the
 * Company module's own delete button, which blocks instead) any Leads/
 * Accounts/Deals too. A Company that still has other Master Data rows
 * (other apps/properties) is never touched. Returns how many companies
 * (and their wired records) were removed, for the response message. */
async function cascadeDeleteEmptyCompanies(candidateCompanyIds, user) {
  const uniqueIds = [...new Set(candidateCompanyIds)]
  if (!uniqueIds.length) return { companies: 0, leads: 0, accounts: 0, deals: 0, contacts: 0 }

  const placeholders = uniqueIds.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(uniqueIds.map((id, i) => [`id${i}`, id]))
  const stillHasRows = await query(`SELECT DISTINCT company_id FROM master_data WHERE company_id IN (${placeholders})`, params)
  const stillHasSet = new Set(stillHasRows.map((r) => r.company_id))
  const emptyIds = uniqueIds.filter((id) => !stillHasSet.has(id))
  if (!emptyIds.length) return { companies: 0, leads: 0, accounts: 0, deals: 0, contacts: 0 }

  const ep = emptyIds.map((_, i) => `:id${i}`).join(',')
  const eparams = Object.fromEntries(emptyIds.map((id, i) => [`id${i}`, id]))
  const companies = await query(`SELECT id, seller_name FROM companies WHERE id IN (${ep})`, eparams)
  if (!companies.length) return { companies: 0, leads: 0, accounts: 0, deals: 0, contacts: 0 }

  const [leadCount] = await query(`SELECT COUNT(*) AS c FROM leads WHERE company_id IN (${ep})`, eparams)
  const [accountCount] = await query(`SELECT COUNT(*) AS c FROM accounts WHERE company_id IN (${ep})`, eparams)
  const [dealCount] = await query(`SELECT COUNT(*) AS c FROM deals WHERE company_id IN (${ep})`, eparams)
  const [contactCount] = await query(`SELECT COUNT(*) AS c FROM contacts WHERE company_id IN (${ep})`, eparams)

  await query(`DELETE FROM poc_company_deliveries WHERE company_id IN (${ep})`, eparams)
  await query(`DELETE FROM leads WHERE company_id IN (${ep})`, eparams)
  await query(`DELETE FROM accounts WHERE company_id IN (${ep})`, eparams)
  await query(`DELETE FROM deals WHERE company_id IN (${ep})`, eparams)
  await query(`DELETE FROM contacts WHERE company_id IN (${ep})`, eparams)
  await query(`DELETE t FROM companies t FORCE INDEX (PRIMARY) WHERE t.id IN (${ep})`, eparams)

  for (let i = 0; i < companies.length; i += ACTIVITY_INSERT_BATCH_SIZE) {
    const batch = companies.slice(i, i + ACTIVITY_INSERT_BATCH_SIZE)
    const activityPlaceholders = batch.map((_, j) => `(:id${j}, 'Company', :recordId${j}, :label${j}, 'deleted', :detail${j}, :actor${j}, :actorId${j})`).join(',')
    const activityParams = {}
    batch.forEach((row, j) => {
      activityParams[`id${j}`] = newId('ACT')
      activityParams[`recordId${j}`] = row.id
      activityParams[`label${j}`] = row.seller_name
      activityParams[`detail${j}`] = `${user.name} deleted Company ${row.id} (${row.seller_name}) and its wired Leads/Accounts/Deals/Contacts — its last Master Data row was just removed`
      activityParams[`actor${j}`] = user.name
      activityParams[`actorId${j}`] = user.id
    })
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id) VALUES ${activityPlaceholders}`,
      activityParams
    )
  }

  return {
    companies: companies.length,
    leads: Number(leadCount?.c || 0),
    accounts: Number(accountCount?.c || 0),
    deals: Number(dealCount?.c || 0),
    contacts: Number(contactCount?.c || 0),
  }
}

function cascadeSuffix(result) {
  if (!result.companies) return ''
  const parts = []
  if (result.leads) parts.push(`${result.leads} Lead${result.leads === 1 ? '' : 's'}`)
  if (result.accounts) parts.push(`${result.accounts} Account${result.accounts === 1 ? '' : 's'}`)
  if (result.deals) parts.push(`${result.deals} Deal${result.deals === 1 ? '' : 's'}`)
  if (result.contacts) parts.push(`${result.contacts} Contact${result.contacts === 1 ? '' : 's'}`)
  const wired = parts.length ? ` (with ${parts.join(', ')})` : ''
  return ` Also removed ${result.companies} Compan${result.companies === 1 ? 'y' : 'ies'} that had no Master Data left${wired}.`
}

/** DELETE /master-data/:id — BA (and Root) only. Removing a property row
 * normally just removes that row — but if it was the Company's LAST
 * Master Data row, the Company (and everything wired to it) cascades away
 * too, see cascadeDeleteEmptyCompanies. */
export const deleteMasterDataRow = asyncHandler(async (req, res) => {
  if (!can(req.user, 'masterData', 'delete') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to delete Master Data.' })
  }
  const rows = await query('SELECT id, seller_name, company_id FROM master_data WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!rows.length) return res.status(404).json({ error: 'Master Data row not found.' })
  const row = rows[0]

  await query('DELETE FROM master_data WHERE id = :id', { id: row.id })
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'MasterData', :recordId, :label, 'deleted', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'), recordId: row.id, label: row.seller_name,
      detail: `${req.user.name} deleted Master Data row ${row.id} (${row.seller_name})`,
      actor: req.user.name, actorId: req.user.id,
    }
  )
  const cascade = await cascadeDeleteEmptyCompanies([row.company_id], req.user)
  res.json({ message: `Deleted ${row.id}.${cascadeSuffix(cascade)}` })
})

/** DELETE /master-data — bulk variant, same BA/Root gate. Body: { ids: [...] }. */
export const deleteMasterDataBulk = asyncHandler(async (req, res) => {
  if (!can(req.user, 'masterData', 'delete') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to delete Master Data.' })
  }
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : []
  if (!ids.length) return res.status(400).json({ error: 'Select at least one row to delete.' })

  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  const rows = await query(`SELECT id, seller_name, company_id FROM master_data FORCE INDEX (PRIMARY) WHERE id IN (${placeholders})`, params)
  if (!rows.length) return res.status(404).json({ error: 'None of the selected rows were found.' })

  // Single-table DELETE doesn't support index hints in MySQL — the
  // multi-table form (aliased table) does, so that's used here purely to
  // get FORCE INDEX onto the statement, not because this is actually a join.
  await query(`DELETE t FROM master_data t FORCE INDEX (PRIMARY) WHERE t.id IN (${placeholders})`, params)
  // One activity-log row per deleted record, but as a single multi-row
  // INSERT (not one round trip per row) — a few thousand rows selected for
  // bulk delete used to mean a few thousand sequential INSERTs, which alone
  // was ~2ms/row x N round trips (the actual cost of a bulk delete at real
  // scale, once the FORCE INDEX fix above took the SELECT/DELETE themselves
  // out of the picture).
  for (let i = 0; i < rows.length; i += ACTIVITY_INSERT_BATCH_SIZE) {
    const batch = rows.slice(i, i + ACTIVITY_INSERT_BATCH_SIZE)
    const activityPlaceholders = batch.map((_, j) => `(:id${j}, 'MasterData', :recordId${j}, :label${j}, 'deleted', :detail${j}, :actor${j}, :actorId${j})`).join(',')
    const activityParams = {}
    batch.forEach((row, j) => {
      activityParams[`id${j}`] = newId('ACT')
      activityParams[`recordId${j}`] = row.id
      activityParams[`label${j}`] = row.seller_name
      activityParams[`detail${j}`] = `${req.user.name} bulk-deleted Master Data row ${row.id} (${row.seller_name})`
      activityParams[`actor${j}`] = req.user.name
      activityParams[`actorId${j}`] = req.user.id
    })
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id) VALUES ${activityPlaceholders}`,
      activityParams
    )
  }
  const cascade = await cascadeDeleteEmptyCompanies(rows.map((r) => r.company_id), req.user)
  res.json({ message: `Deleted ${rows.length} Master Data row${rows.length === 1 ? '' : 's'}.${cascadeSuffix(cascade)}` })
})

// Multi-value fields (gam_partner, sdk_adapters) are stored comma-joined per
// row (e.g. "Crackle, Adsolut"), so a plain DISTINCT would surface whole
// combinations as single filter options instead of the individual partners
// people actually want to filter by. Split every row's value on comma and
// dedupe so each real-world value becomes its own option.
export function splitDistinctValues(rows) {
  const seen = new Set()
  for (const { v } of rows) {
    for (const part of String(v || '').split(',')) {
      const trimmed = part.trim()
      if (trimmed) seen.add(trimmed)
    }
  }
  return [...seen].sort((a, b) => a.localeCompare(b))
}

// Normalizes a filter value to an array regardless of whether the client
// sent one value, several (repeated query-string keys become an array via
// Express's default qs parsing), or nothing — every filter below is
// multi-select, so this is the one place that shape gets resolved.
function toArrayParam(v) {
  if (Array.isArray(v)) return v.filter((x) => x !== '' && x != null)
  if (v === undefined || v === null || v === '') return []
  return [v]
}

// A handful of Master Data columns can legitimately hold more than one value
// in a single cell, comma/slash-joined (e.g. mediation = "AdMob, Unity") —
// see companyEnrichment.js's MULTI_VALUE_FIELDS, same columns. An exact IN
// match would miss any row where the selected value isn't the ONLY value in
// the cell, so these use LIKE-per-selected-value (OR'd) instead of IN.
const LIKE_MODE_COLUMNS = new Set(['mediation', 'sdk_adapters', 'gam_partner', 'top_3_countries'])

// DAU/MAU/Installs/etc. are stored as VARCHAR (uploads bring free text like
// "5,000,000" or "NA") — a plain multi-select of raw uploaded strings isn't
// a meaningful way to filter "over 50,000", so these 5 get a real numeric
// comparison operator instead. param -> db column, shared by Master Data,
// Company (wrapped in EXISTS), and Strategy.
export const NUMERIC_FILTER_COLUMNS = {
  dau: 'dau', mau: 'mau', last30DaysDownloads: 'last_30_days_downloads', installs: 'installs', rating: 'rating',
}
const NUMERIC_OPERATORS = new Set(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between'])

/** Builds the WHERE fragment for one numeric-operator filter — "top10" is
 * deliberately NOT handled here, it's a sort+limit override on the whole
 * query (see applyTop10Override below), not a per-row condition that
 * combines with other filters via AND. Values are validated as finite JS
 * numbers before being interpolated (never user-controlled strings), so
 * this is safe without needing a bind parameter. */
export function numericOperatorClause(alias, column, op, rawValue, rawValue2) {
  if (!NUMERIC_OPERATORS.has(op)) return ''
  const v1 = Number(rawValue)
  if (!Number.isFinite(v1)) return ''
  const colExpr = `CAST(REPLACE(${alias}.${column}, ',', '') AS DECIMAL(20,4))`
  const guard = `${alias}.${column} REGEXP '^[0-9]+(\\.[0-9]+)?$'`
  switch (op) {
    case 'eq': return ` AND (${guard} AND ${colExpr} = ${v1})`
    case 'ne': return ` AND (${guard} AND ${colExpr} <> ${v1})`
    case 'gt': return ` AND (${guard} AND ${colExpr} > ${v1})`
    case 'gte': return ` AND (${guard} AND ${colExpr} >= ${v1})`
    case 'lt': return ` AND (${guard} AND ${colExpr} < ${v1})`
    case 'lte': return ` AND (${guard} AND ${colExpr} <= ${v1})`
    case 'between': {
      const v2 = Number(rawValue2)
      if (!Number.isFinite(v2)) return ''
      const lo = Math.min(v1, v2)
      const hi = Math.max(v1, v2)
      return ` AND (${guard} AND ${colExpr} BETWEEN ${lo} AND ${hi})`
    }
    default: return ''
  }
}

/** Finds the first NUMERIC_FILTER_COLUMNS param whose op is "top10" in a
 * query/body object, if any. Only one can apply per request — "top 10 by
 * DAU" and "top 10 by Rating" at once isn't a coherent single sort. */
export function findTop10Request(queryParams) {
  for (const [param, column] of Object.entries(NUMERIC_FILTER_COLUMNS)) {
    if (queryParams[`${param}Op`] === 'top10') return { param, column }
  }
  return null
}

/** Builds "<alias>.<column> IN (...)" or, for LIKE_MODE_COLUMNS, an OR'd
 * LIKE chain — the one clause-builder both masterWhere (direct column) and
 * buildCompanyWhere (wrapped in its own EXISTS) share. */
function multiValueClause(params, alias, param, column, rawValue) {
  const values = toArrayParam(rawValue)
  if (!values.length) return ''
  if (LIKE_MODE_COLUMNS.has(column)) {
    const ors = values.map((_, i) => `${alias}.${column} LIKE :${param}${i}`)
    values.forEach((v, i) => { params[`${param}${i}`] = `%${v}%` })
    return ` AND (${ors.join(' OR ')})`
  }
  const placeholders = values.map((_, i) => `:${param}${i}`)
  values.forEach((v, i) => { params[`${param}${i}`] = v })
  return ` AND ${alias}.${column} IN (${placeholders.join(',')})`
}

// Every column shown in the Master Data table is filterable here, multi-
// select (param name -> db column) — id/company_id/seller_name/created_at
// are covered by the `q` search and the date-range filter below instead.
// Shared by masterWhere (building the query) and listMasterData's facets
// block (populating each picker's options), so adding a new filterable
// column is one line here, nowhere else.
const MASTER_DATA_FILTERS = [
  ['leadAssignedBy', 'lead_assigned_by'],
  ['appName', 'app_name'],
  ['inventoryType', 'inventory_type'],
  ['appType', 'app_type'],
  ['gamPartner', 'gam_partner'],
  ['domainBundleId', 'domain_bundle_id'],
  ['appWebsite', 'app_website'],
  ['adsTxtUrl', 'ads_txt_url'],
  ['developerCompanyUrl', 'developer_company_url'],
  ['country', 'publisher_country'],
  ['mediation', 'mediation'],
  ['sdkAdapters', 'sdk_adapters'],
  ['top3Countries', 'top_3_countries'],
  ['inAppPurchase', 'in_app_purchase'],
  ['containsAds', 'contains_ads'],
  ['category', 'category'],
  ['activeStatus', 'active_status'],
  ['tier', 'tier'],
  ['reviews', 'reviews'],
  ['contentRating', 'content_rating'],
  ['usingGam', 'using_gam'],
  // dau/mau/last30DaysDownloads/installs/rating are deliberately NOT here —
  // they're numeric-operator filters (Equals/Greater Than/Between/Top 10),
  // applied separately below via NUMERIC_FILTER_COLUMNS, not multi-select.
]

function masterWhere(queryParams, params) {
  const { q, companyId, contact, from, to } = queryParams
  let where = ' WHERE 1=1'
  // Multi-select, same as every MASTER_DATA_FILTERS column — kept as its
  // own named param (not folded into that array) because its facet needs a
  // seller_name label, not the raw company_id value, see listMasterData.
  where += multiValueClause(params, 'm', 'companyId', 'company_id', companyId)
  for (const [param, column] of MASTER_DATA_FILTERS) {
    where += multiValueClause(params, 'm', param, column, queryParams[param])
  }
  for (const [param, column] of Object.entries(NUMERIC_FILTER_COLUMNS)) {
    where += numericOperatorClause('m', column, queryParams[`${param}Op`], queryParams[`${param}Value`], queryParams[`${param}Value2`])
  }
  if (from) {
    where += ' AND m.created_at >= :from'
    params.from = from
  }
  if (to) {
    where += ' AND m.created_at <= :to'
    params.to = `${to} 23:59:59`
  }
  if (q) {
    where += ' AND ' + searchCondition({
      index: 'ft_md_search',
      matchCols: 'm.seller_name, m.app_name, m.domain_bundle_id, m.company_id, m.category, m.gam_partner',
      likeCols: ['m.seller_name', 'm.app_name', 'm.domain_bundle_id', 'm.company_id', 'm.category', 'm.gam_partner'],
      q, params, key: 'q',
    })
  }
  if (contact) {
    // Matching contacts are found once (full-text narrowed), not re-checked
    // per Master Data row.
    where += ` AND m.company_id IN (SELECT ct.company_id FROM contacts ct WHERE ${searchCondition({
      index: 'ft_contacts_search',
      matchCols: 'ct.first_name, ct.last_name, ct.email, ct.contact_no, ct.designation, ct.linkedin_id',
      likeCols: ['ct.first_name', 'ct.last_name', 'ct.email', 'ct.contact_no'],
      q: contact, params, key: 'contact',
    })})`
  }
  return where
}

/** Builds every Master Data filter picker's option list — ~21 DISTINCT
 * full-table scans plus the Seller/Company picker. This used to run inline
 * on EVERY listMasterData call (every page turn, every pageSize change,
 * every filter click), which at real scale (30k-200k+ rows) meant 20+
 * parallel full scans on top of the actual list query on every single
 * click — the direct cause of "Failed to fetch" under load (the request
 * either timed out client-side or the connection pool/response got dropped
 * mid-flight). Filter OPTIONS don't change between page 1 and page 2, so
 * this is now its own endpoint the frontend calls once on mount instead. */
export async function buildMasterDataFacets() {
  if (facetStoreReady()) {
    // Precomputed distinct values (services/facetStore.js) — milliseconds,
    // no matter how big master_data gets.
    const sets = await mapLimit(MASTER_DATA_FILTERS, FACET_CONCURRENCY, ([, column]) => readFacet('md', column, 500))
    const facets = {}
    MASTER_DATA_FILTERS.forEach(([param, column], i) => {
      facets[param] = LIKE_MODE_COLUMNS.has(column) ? splitDistinctValues(sets[i]) : sets[i].map((r) => r.v)
    })
    const companyPickerRows = await query(`SELECT id, seller_name FROM companies ORDER BY seller_name ASC LIMIT 2000`)
    facets.companyId = companyPickerRows.map((r) => ({ value: r.id, label: r.seller_name }))
    return facets
  }

  // At most FACET_CONCURRENCY scans at once (was all ~21 in parallel, which
  // took every DB connection and blocked logins). Results are cached and
  // shared by every user — see getMasterDataFacets.
  const facetRowSets = await mapLimit(MASTER_DATA_FILTERS, FACET_CONCURRENCY, ([, column]) =>
    query(`SELECT DISTINCT ${column} AS v FROM master_data WHERE ${column} IS NOT NULL AND ${column} <> '' ORDER BY v LIMIT 500`)
  )
  const facets = {}
  MASTER_DATA_FILTERS.forEach(([param, column], i) => {
    facets[param] = LIKE_MODE_COLUMNS.has(column) ? splitDistinctValues(facetRowSets[i]) : facetRowSets[i].map((r) => r.v)
  })
  const companyPickerRows = await query(`SELECT id, seller_name FROM companies ORDER BY seller_name ASC LIMIT 2000`)
  facets.companyId = companyPickerRows.map((r) => ({ value: r.id, label: r.seller_name }))
  return facets
}

export const getMasterDataFacets = asyncHandler(async (req, res) => {
  if (!can(req.user, 'masterData', 'view') && !can(req.user, 'dashboard', 'view')) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  await ensureSchemaFeatures()
  if (req.query.fresh) {
    // Right after an upload: pull the new rows' values in now, then rebuild.
    await syncFacets().catch(() => {})
    invalidate('facets:master-data')
  }
  res.json({ facets: await cached('facets:master-data', FACET_TTL_MS, buildMasterDataFacets, { staleMs: FACET_STALE_MS }) })
})

export const listMasterData = asyncHandler(async (req, res) => {
  if (!can(req.user, 'masterData', 'view') && !can(req.user, 'dashboard', 'view')) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const { page, pageSize: requestedPageSize, offset: requestedOffset } = parsePagination(req.query, 10)
  const isPrivileged = req.user.isRoot || req.user.team === 'BA'
  if (!isPrivileged && page > 1) {
    return res.status(403).json({ error: 'You can only view the first 10 rows of Master Data. Contact your Administrator to view more.' })
  }
  const pageSize = isPrivileged ? requestedPageSize : Math.min(requestedPageSize, 10)
  const offset = isPrivileged ? requestedOffset : 0
  await ensureSchemaFeatures()
  const params = {}
  const where = masterWhere(req.query, params)

  // The WHERE only references master_data (m.*), so the companies join was
  // pure overhead on the count. Counting 500k+ rows on every page turn is the
  // expensive part of this endpoint, so the total is cached briefly (and
  // dropped on any write — see middleware/cacheInvalidation.js).
  const total = await cachedCount('master_data', `SELECT COUNT(*) AS total FROM master_data m ${where}`, params)

  // "Top 10" isn't a per-row condition — it replaces the normal sort/page
  // with "the 10 highest values of this column", ignoring whatever page the
  // UI was otherwise on.
  const top10 = findTop10Request(req.query)
  const orderClause = top10
    ? `ORDER BY CAST(REPLACE(m.${top10.column}, ',', '') AS DECIMAL(20,4)) DESC`
    : 'ORDER BY m.created_at DESC'
  const limitClause = top10 ? 'LIMIT 10' : `LIMIT ${pageSize} OFFSET ${offset}`

  // Deferred join: find just the page's ids first (walks the created_at
  // index, no wide rows), then fetch full rows for those ids only. Keeps deep
  // pages fast as the table grows into millions of rows.
  const rows = await query(
    `SELECT m.*,
      c.status AS company_status, c.channel AS company_channel,
      (SELECT COUNT(*) FROM contacts ct WHERE ct.company_id = m.company_id) AS contact_count
    FROM (SELECT m.id FROM master_data m ${where} ${orderClause} ${limitClause}) page
    JOIN master_data m ON m.id = page.id
    LEFT JOIN companies c ON c.id = m.company_id
    ${orderClause}`,
    params
  )

  // Filter picker options are fetched once via GET /master-data/facets, not
  // rebuilt here on every page/filter change — see buildMasterDataFacets.
  res.json({ data: rows, ...pageMeta(total, page, pageSize, offset, rows.length) })
})

/** POST /master-data/export — "Bulk Download", BA (and Root) only. Streams
 * EVERY Master Data column (SELECT * — nothing picked/omitted), either for
 * an explicit checkbox selection (`masterDataIds`) or for whatever the
 * current on-screen filters match, same split as Company's own export. */
export const exportMasterData = asyncHandler(async (req, res) => {
  if (!can(req.user, 'masterData', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to export Master Data.' })
  }
  const body = req.body || {}
  const selectedIds = Array.isArray(body.masterDataIds) ? body.masterDataIds.filter(Boolean) : null

  let idRows
  if (selectedIds && selectedIds.length) {
    idRows = []
    for (let i = 0; i < selectedIds.length; i += EXPORT_BATCH_SIZE) {
      const batch = selectedIds.slice(i, i + EXPORT_BATCH_SIZE)
      const placeholders = batch.map((_, j) => `:id${j}`).join(',')
      const params = Object.fromEntries(batch.map((id, j) => [`id${j}`, id]))
      idRows.push(...await query(`SELECT id FROM master_data FORCE INDEX (PRIMARY) WHERE id IN (${placeholders})`, params))
    }
  } else {
    const params = {}
    const where = masterWhere(body, params)
    idRows = await query(`SELECT m.id FROM master_data m ${where} ORDER BY m.created_at DESC`, params)
  }
  if (!idRows.length) {
    return res.status(400).json({ error: 'No Master Data rows match the selected filters.' })
  }
  const allIds = idRows.map((r) => r.id)

  const fileName = `tapmind-master-data-${Date.now()}.csv`
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  res.setHeader('X-Export-Row-Count', String(allIds.length))
  res.setHeader('Access-Control-Expose-Headers', 'X-Export-Row-Count')

  let headerWritten = false
  for (let i = 0; i < allIds.length; i += EXPORT_BATCH_SIZE) {
    const batchIds = allIds.slice(i, i + EXPORT_BATCH_SIZE)
    const placeholders = batchIds.map((_, j) => `:id${j}`).join(',')
    const idParams = Object.fromEntries(batchIds.map((id, j) => [`id${j}`, id]))
    // FORCE INDEX (PRIMARY) is load-bearing, not a micro-optimization: at
    // real scale MariaDB's optimizer picks a full table scan over the
    // obvious PK lookup for a large IN-list (confirmed via EXPLAIN — 1.5s+
    // per 5000-row batch scanning the whole table vs ~150ms using the
    // index), which is what turned a 100k-row export into 30+ seconds and
    // was the actual cause of the export hanging/"Failed to fetch" at scale.
    const rows = await query(`SELECT * FROM master_data FORCE INDEX (PRIMARY) WHERE id IN (${placeholders}) ORDER BY created_at DESC`, idParams)
    if (!rows.length) continue
    if (!headerWritten) {
      res.write(`${Object.keys(rows[0]).map(csvEscape).join(',')}\n`)
      headerWritten = true
    }
    for (const row of rows) {
      res.write(`${Object.values(row).map(csvEscape).join(',')}\n`)
    }
  }
  res.end()
})

export const bulkUpload = asyncHandler(async (req, res) => {
  if (!can(req.user, 'masterData', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to bulk upload Master Data.' })
  }
  if (!req.file) return res.status(400).json({ error: 'Upload an Excel file (.xlsx).' })

  const { records, errors: parseErrors } = parseBaWorkbook(req.file.buffer)
  if (!records.length) {
    return res.status(400).json({
      error: 'No valid rows (Seller Name required).',
      parseErrors,
      errorCsv: parseErrors.length ? buildErrorCsv(parseErrors) : undefined,
      errorFileName: parseErrors.length ? 'master-data-upload-errors.csv' : undefined,
    })
  }

  const result = await insertMasterData(records, req.user, req.file.originalname)
  const combinedErrors = [...parseErrors, ...result.errors]
  res.status(201).json({
    message: `Uploaded ${result.success} Master Data rows. ${result.companiesCreated} new companies (unique Seller Name).`
      + (combinedErrors.length ? ` ${combinedErrors.length} row(s) rejected — download the error file for details.` : ''),
    parseErrors,
    ...result,
    errorCsv: combinedErrors.length ? buildErrorCsv(combinedErrors) : undefined,
    errorFileName: combinedErrors.length ? 'master-data-upload-errors.csv' : undefined,
  })
})

/** Company module's bulk *update* — re-upload an edited export (matched by
 * Master Data ID) to update existing properties in bulk. Deliberately
 * separate from bulkUpload above: this never creates new companies/rows,
 * it only edits ones that already exist. */
export const bulkUpdate = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'edit') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to bulk update Company data.' })
  }
  if (!req.file) return res.status(400).json({ error: 'Upload an Excel/CSV file exported from Company → Export.' })

  const { records, errors: parseErrors } = parseCompanyUpdateWorkbook(req.file.buffer)
  if (!records.length) {
    return res.status(400).json({
      error: 'No valid rows (Master Data ID required).',
      parseErrors,
      errorCsv: parseErrors.length ? buildErrorCsv(parseErrors) : undefined,
      errorFileName: parseErrors.length ? 'company-bulk-update-errors.csv' : undefined,
    })
  }

  const result = await updateMasterDataBulk(records, req.user)
  const combinedErrors = [...parseErrors, ...result.errors]
  res.status(200).json({
    message: `Updated ${result.success} Master Data properties.`
      + (combinedErrors.length ? ` ${combinedErrors.length} row(s) rejected — download the error file for details.` : ''),
    parseErrors,
    ...result,
    errorCsv: combinedErrors.length ? buildErrorCsv(combinedErrors) : undefined,
    errorFileName: combinedErrors.length ? 'company-bulk-update-errors.csv' : undefined,
  })
})

// Company List is intentionally restricted to a fixed set of columns/filters
// (Company ID, Uploaded date, Name, Status, Inventory Type, DAU, Category,
// HQ Country, Properties, GAM Partners, Mediation Platform, ThirdParty SDK).
// Inventory Type / DAU / GAM Partner / Mediation / ThirdParty SDK are rolled
// up across every Master Data property the company has (see
// services/companyEnrichment.js) rather than a single snapshot value, so
// filtering on them checks the property-level data, not the companies table.
// Shared by listCompanies and exportCompanies so the export always matches
// exactly what the filters on screen produced.
// Direct `companies` columns (plain multi-select IN) vs. rolled-up Master
// Data columns (EXISTS against any of the company's properties) — matches
// which table the data actually lives on; see the big comment above.
const COMPANY_DIRECT_FILTERS = [
  ['status', 'status'],
  // The actual system-tracked creator of this Company row — set once, at
  // creation, to the uploading BA (bulk upload), the creating user (manual
  // Add Company), or the literal "Website Form" (auto-created from a
  // website inquiry). Distinct from Master Data's own per-property
  // "Lead Assigned By" field below (free text from the upload sheet, not
  // necessarily the uploader) — see COMPANY_MD_FILTERS' leadAssignedBy.
  ['uploadedBy', 'created_by_name'],
]
// Rolled-up Master Data columns — matches a company if ANY of its uploaded
// properties has a value in the selected set. Expanded to cover every
// column in the required filter list, not just the handful Company's table
// itself displays (the rest are still real, queryable filters even though
// they're not a visible column here).
//
// category/country/tier used to be COMPANY_DIRECT_FILTERS (filtering on the
// companies table's own column) — but that column is only ever set once,
// when the company is FIRST created from its first uploaded property, and
// is never updated by later uploads (see upsertCompany's "kept as-is"
// comment). A company whose second property has a different category than
// its first would never match a Category filter for that second property's
// real value. Moved here so filtering checks every property's actual data,
// same as every other Master Data-derived filter.
const COMPANY_MD_FILTERS = [
  ['inventoryType', 'inventory_type'],
  ['appType', 'app_type'],
  ['gamPartner', 'gam_partner'],
  ['mediation', 'mediation'],
  ['sdkAdapters', 'sdk_adapters'],
  ['top3Countries', 'top_3_countries'],
  ['inAppPurchase', 'in_app_purchase'],
  ['containsAds', 'contains_ads'],
  ['activeStatus', 'active_status'],
  ['usingGam', 'using_gam'],
  ['developerCompanyUrl', 'developer_company_url'],
  ['leadAssignedBy', 'lead_assigned_by'],
  ['category', 'category'],
  ['country', 'publisher_country'],
  ['tier', 'tier'],
  // dau/mau/last30DaysDownloads/installs/rating: numeric-operator filters,
  // see NUMERIC_FILTER_COLUMNS below, not multi-select.
]

function buildCompanyWhere(queryParams) {
  const { q, from, to, companyId } = queryParams
  let where = ' WHERE 1=1'
  const params = {}
  // Seller/Company picker — multi-select against the company's own id.
  where += multiValueClause(params, 'c', 'companyId', 'id', companyId)
  if (q) {
    // Same three places as before (company itself, its contacts, its
    // properties), but each side is resolved ONCE via its full-text index
    // instead of a per-company EXISTS scan.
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
      likeCols: ['m.app_name', 'm.domain_bundle_id', 'm.gam_partner'], q, params, key: 'qm',
    })
    where += ` AND (
      ${companySide}
      OR c.id IN (SELECT ct.company_id FROM contacts ct WHERE ${contactSide})
      OR c.id IN (SELECT m.company_id FROM master_data m WHERE ${propertySide})
    )`
  }
  for (const [param, column] of COMPANY_DIRECT_FILTERS) {
    where += multiValueClause(params, 'c', param, column, queryParams[param])
  }
  for (const [param, column] of COMPANY_MD_FILTERS) {
    const values = toArrayParam(queryParams[param])
    if (!values.length) continue
    if (LIKE_MODE_COLUMNS.has(column)) {
      const ors = values.map((_, i) => `m.${column} LIKE :${param}${i}`)
      values.forEach((v, i) => { params[`${param}${i}`] = `%${v}%` })
      where += ` AND EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id AND (${ors.join(' OR ')}))`
    } else {
      const placeholders = values.map((_, i) => `:${param}${i}`)
      values.forEach((v, i) => { params[`${param}${i}`] = v })
      where += ` AND EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id AND m.${column} IN (${placeholders.join(',')}))`
    }
  }
  for (const [param, column] of Object.entries(NUMERIC_FILTER_COLUMNS)) {
    const clause = numericOperatorClause('m', column, queryParams[`${param}Op`], queryParams[`${param}Value`], queryParams[`${param}Value2`])
    if (clause) where += ` AND EXISTS (SELECT 1 FROM master_data m WHERE m.company_id = c.id${clause})`
  }
  if (from) {
    where += ' AND c.created_at >= :from'
    params.from = from
  }
  if (to) {
    where += ' AND c.created_at <= :to'
    params.to = `${to} 23:59:59`
  }
  return { where, params }
}

/** GET /companies/suggest?q= — lightweight typeahead for the Lead creation
 * form's "Company Name" field. Deliberately NOT the full listCompanies query
 * (no enrichment rollup, no facets, capped at 15 rows) — that endpoint is far
 * too heavy to call on every keystroke against 30-50k companies. */
export const suggestCompanies = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'create') && !can(req.user, 'companies', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const q = String(req.query.q || '').trim()
  if (!q) return res.json({ data: [] })
  const rows = await query(
    `SELECT id, seller_name, inventory_type, app_website, developer_company_url, publisher_country, tier, category
     FROM companies WHERE seller_name LIKE :q ORDER BY seller_name ASC LIMIT 15`,
    { q: `%${q}%` }
  )
  res.json({ data: rows })
})

/** Same reasoning as buildMasterDataFacets above — own endpoint, called
 * once on mount, not rebuilt on every page/filter change. */
export async function buildCompanyFacets() {
  if (facetStoreReady()) {
    const directSets = await mapLimit(COMPANY_DIRECT_FILTERS, FACET_CONCURRENCY, ([, column]) => readFacet('companies', column, 1000))
    const mdSets = await mapLimit(COMPANY_MD_FILTERS, FACET_CONCURRENCY, ([, column]) => readFacet('md', column, 500))
    const facets = {}
    COMPANY_DIRECT_FILTERS.forEach(([param], i) => { facets[param] = directSets[i].map((r) => r.v) })
    COMPANY_MD_FILTERS.forEach(([param, column], i) => {
      facets[param] = LIKE_MODE_COLUMNS.has(column) ? splitDistinctValues(mdSets[i]) : mdSets[i].map((r) => r.v)
    })
    const companyPickerRows = await query(`SELECT id, seller_name FROM companies ORDER BY seller_name ASC LIMIT 2000`)
    facets.companyId = companyPickerRows.map((r) => ({ value: r.id, label: r.seller_name }))
    return facets
  }

  // Bounded concurrency + cached (see getCompanyFacets) — this used to fire
  // every scan at once, on every Companies page visit, for every user.
  const directFacetSets = await mapLimit(COMPANY_DIRECT_FILTERS, FACET_CONCURRENCY, ([, column]) =>
    query(`SELECT DISTINCT ${column} AS v FROM companies WHERE ${column} IS NOT NULL AND ${column} <> '' ORDER BY v LIMIT 1000`)
  )
  const mdFacetSets = await mapLimit(COMPANY_MD_FILTERS, FACET_CONCURRENCY, ([, column]) =>
    query(`SELECT DISTINCT ${column} AS v FROM master_data WHERE ${column} IS NOT NULL AND ${column} <> '' ORDER BY v LIMIT 500`)
  )
  const facets = {}
  COMPANY_DIRECT_FILTERS.forEach(([param], i) => { facets[param] = directFacetSets[i].map((r) => r.v) })
  COMPANY_MD_FILTERS.forEach(([param, column], i) => {
    facets[param] = LIKE_MODE_COLUMNS.has(column) ? splitDistinctValues(mdFacetSets[i]) : mdFacetSets[i].map((r) => r.v)
  })
  const companyPickerRows = await query(`SELECT id, seller_name FROM companies ORDER BY seller_name ASC LIMIT 2000`)
  facets.companyId = companyPickerRows.map((r) => ({ value: r.id, label: r.seller_name }))
  return facets
}

export const getCompanyFacets = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'view') && !can(req.user, 'dashboard', 'view')) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  await ensureSchemaFeatures()
  if (req.query.fresh) {
    // Right after an upload: pull the new rows' values in now, then rebuild.
    await syncFacets().catch(() => {})
    invalidate('facets:companies')
  }
  res.json({ facets: await cached('facets:companies', FACET_TTL_MS, buildCompanyFacets, { staleMs: FACET_STALE_MS }) })
})

export const listCompanies = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'view') && !can(req.user, 'dashboard', 'view')) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  await ensureSchemaFeatures()
  const { where, params } = buildCompanyWhere(req.query)

  const total = await cachedCount('companies', `SELECT COUNT(*) AS total FROM companies c ${where}`, params)

  // "Top 10" here means by the company's TOTAL (summed across every
  // property) value — the same "Total DAU"/"Total MAU" number the table
  // itself shows — not any single property's raw figure.
  const top10 = findTop10Request(req.query)
  // Top 10 by a total: read from the precomputed, indexed company_totals
  // (services/companyTotals.js) when available — otherwise sum live.
  const useTotals = top10 && companyTotalsReady()
  const orderClause = useTotals
    ? `ORDER BY (SELECT t.${top10.column} FROM company_totals t WHERE t.company_id = c.id) DESC`
    : top10
    ? `ORDER BY (
        SELECT COALESCE(SUM(CAST(REPLACE(m.${top10.column}, ',', '') AS DECIMAL(20,4))), 0)
        FROM master_data m WHERE m.company_id = c.id AND m.${top10.column} REGEXP '^[0-9]+(\\.[0-9]+)?$'
      ) DESC`
    : 'ORDER BY c.updated_at DESC'
  const limitClause = top10 ? 'LIMIT 10' : `LIMIT ${pageSize} OFFSET ${offset}`

  const rows = await query(
    `SELECT c.*,
      (SELECT COUNT(*) FROM master_data m WHERE m.company_id = c.id) AS property_count,
      (SELECT COUNT(*) FROM contacts ct WHERE ct.company_id = c.id) AS contact_count,
      (SELECT COUNT(*) FROM leads l WHERE l.company_id = c.id) AS lead_count
    FROM (${useTotals
      // Walk the company_totals index from the top, stop after 10 matches.
      ? `SELECT c.id FROM company_totals t STRAIGHT_JOIN companies c ON c.id = t.company_id ${where} ORDER BY t.${top10.column} DESC ${limitClause}`
      : `SELECT c.id FROM companies c ${where} ${orderClause} ${limitClause}`}) page
    JOIN companies c ON c.id = page.id
    ${orderClause}`,
    params
  )

  const enrichedByCompany = await computeEnrichedSnapshotsForCompanies(rows.map((r) => r.id))
  const data = rows.map((r) => {
    const e = enrichedByCompany[r.id] || {}
    return {
      ...r,
      inventory_type: (e.inventory_type || []).join(', ') || r.inventory_type,
      app_type: (e.app_type || []).join(', ') || r.app_type,
      category: (e.category || []).join(', ') || r.category,
      publisher_country: (e.publisher_country || []).join(', ') || r.publisher_country,
      tier: (e.tier || []).join(', ') || r.tier,
      dau: e.dau ?? 0,
      mau: e.mau ?? 0,
      gam_partner: (e.gam_partner || []).join(', ') || r.gam_partner,
      mediation: (e.mediation || []).join(', '),
      sdk_adapters: (e.sdk_adapters || []).join(', '),
      lead_assigned_by: (e.lead_assigned_by || []).join(', '),
    }
  })

  // Filter picker options are fetched once via GET /companies/facets, not
  // rebuilt here on every page/filter change — see buildCompanyFacets.
  res.json({ data, ...pageMeta(total, page, pageSize, offset, rows.length) })
})

const CSV_COLUMNS = [
  { header: 'Company ID', get: (c) => c.id },
  { header: 'Uploaded Date', get: (c) => c.created_at },
  { header: 'Company Name', get: (c) => c.seller_name },
  { header: 'Status', get: (c) => c.status },
  // Category/HQ Country used to read the Company's own single rolled-up
  // field here — the same value repeated on every property row, and blank
  // whenever that company-level field was never backfilled, even though
  // every individual property genuinely has its own category/country in
  // Master Data. Each property row must show ITS OWN value, same as every
  // other per-property column here, falling back to the company-level
  // field only for the placeholder row of a company with zero properties.
  { header: 'Category', get: (c, m) => m?.category ?? c.category },
  { header: 'HQ Country', get: (c, m) => m?.publisher_country ?? c.publisher_country },
  { header: 'Master Data ID', get: (_c, m) => m?.id },
  { header: 'App Name', get: (_c, m) => m?.app_name },
  { header: 'Domain/BundleID', get: (_c, m) => m?.domain_bundle_id },
  { header: 'Inventory Type', get: (_c, m) => m?.inventory_type },
  { header: 'OS Type', get: (_c, m) => m?.app_type },
  { header: 'GAM Partner', get: (_c, m) => m?.gam_partner },
  { header: 'App Website', get: (_c, m) => m?.app_website },
  { header: 'ads.txt URL', get: (_c, m) => m?.ads_txt_url },
  { header: 'Developer Company URL', get: (_c, m) => m?.developer_company_url },
  { header: 'DAU', get: (_c, m) => m?.dau },
  { header: 'MAU', get: (_c, m) => m?.mau },
  { header: 'Last 30 Days Downloads', get: (_c, m) => m?.last_30_days_downloads },
  { header: 'Mediation Platform', get: (_c, m) => m?.mediation },
  { header: 'ThirdParty SDK', get: (_c, m) => m?.sdk_adapters },
  { header: 'Top 3 Countries', get: (_c, m) => m?.top_3_countries },
  { header: 'In App Purchase', get: (_c, m) => m?.in_app_purchase },
  { header: 'Contains Ads', get: (_c, m) => m?.contains_ads },
  { header: 'Active Status', get: (_c, m) => m?.active_status },
  { header: 'LifeTime Installs', get: (_c, m) => m?.installs },
  { header: 'Tier', get: (_c, m) => m?.tier },
  { header: 'Rating', get: (_c, m) => m?.rating },
  { header: 'Reviews', get: (_c, m) => m?.reviews },
  { header: 'Content Rating', get: (_c, m) => m?.content_rating },
  { header: 'Using GAM', get: (_c, m) => m?.using_gam },
  { header: 'Date Provided', get: (_c, m) => m?.date_of_lead_provided },
  // Lead Assigned By (per property, from the upload sheet) vs Uploaded By
  // (the Company's own actual creator — BA, manual creator, or "Website
  // Form") are different things; see the comment on COMPANY_DIRECT_FILTERS.
  { header: 'Lead Assigned By', get: (_c, m) => m?.lead_assigned_by },
  { header: 'Uploaded By', get: (c) => c.created_by_name },
  { header: 'Provided To', get: (_c, m) => m?.provided_to },
]

function csvEscape(v) {
  const s = v == null ? '' : String(v)
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

// Every batch loop below (id resolution, per-batch company+property fetch)
// is capped at this size regardless of how many rows the export covers in
// total — 500 companies or 200,000, peak memory per batch stays the same,
// only the number of round trips grows. Was 1000, which at real scale
// (100k+ rows) meant 100+ sequential round trips and ~30s exports — each
// round trip's latency dominated over the actual query cost. Raised to
// 5000: still well under any MariaDB max_allowed_packet / placeholder-count
// limit for a ~30-column table, and cuts round trips 5x.
const EXPORT_BATCH_SIZE = 5000

async function fetchIdsInBatches(ids) {
  const out = []
  for (let i = 0; i < ids.length; i += EXPORT_BATCH_SIZE) {
    const batch = ids.slice(i, i + EXPORT_BATCH_SIZE)
    const placeholders = batch.map((_, j) => `:id${j}`).join(',')
    const params = Object.fromEntries(batch.map((id, j) => [`id${j}`, id]))
    const rows = await query(`SELECT id FROM companies FORCE INDEX (PRIMARY) WHERE id IN (${placeholders})`, params)
    out.push(...rows)
  }
  return out
}

/** Full, unaggregated export — one row per (company, Master Data property)
 * pair, respecting whatever filters are active on the Company List (or an
 * explicit `companyIds` selection from the checkboxes), so nothing is lost
 * to the List page's rolled-up/combined display columns.
 *
 * Streams the CSV directly (Content-Type: text/csv) instead of building one
 * giant string and wrapping it in a JSON response — at real-world scale
 * (this table is expected to hold 150k-200k+ companies once Master Data
 * uploads catch up) materializing the whole export as one in-memory string
 * and one JSON payload is the actual failure mode, not just a slow query.
 * Company IDs are resolved first (cheap), then processed in bounded batches
 * — peak memory is one batch's worth of rows, never the full export. POST
 * (not GET) specifically so a large explicit `companyIds` selection doesn't
 * run into URL length limits. */
export const exportCompanies = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const body = req.body || {}
  const selectedIds = Array.isArray(body.companyIds) ? body.companyIds.filter(Boolean) : null

  let idRows
  if (selectedIds && selectedIds.length) {
    idRows = await fetchIdsInBatches(selectedIds)
  } else {
    const { where, params } = buildCompanyWhere(body)
    idRows = await query(`SELECT id FROM companies c ${where} ORDER BY c.seller_name ASC`, params)
  }
  if (!idRows.length) {
    return res.status(400).json({ error: 'No companies match the selected filters.' })
  }
  const allIds = idRows.map((r) => r.id)
  const companyCount = allIds.length

  // Response headers (including the export counts, via X-Export-* below)
  // have to be set before the first res.write() — it flushes them
  // implicitly on first call, after which they can no longer be changed.
  // So count properties with a cheap COUNT(*) pass first, batched the same
  // way, rather than tallying while streaming and trying to set headers
  // afterward (which would throw ERR_HTTP_HEADERS_SENT).
  let propertyCount = 0
  for (let i = 0; i < allIds.length; i += EXPORT_BATCH_SIZE) {
    const batchIds = allIds.slice(i, i + EXPORT_BATCH_SIZE)
    const placeholders = batchIds.map((_, j) => `:id${j}`).join(',')
    const idParams = Object.fromEntries(batchIds.map((id, j) => [`id${j}`, id]))
    const [row] = await query(`SELECT COUNT(*) AS cnt FROM master_data FORCE INDEX (idx_md_company) WHERE company_id IN (${placeholders})`, idParams)
    propertyCount += Number(row?.cnt || 0)
  }

  const fileName = `tapmind-companies-${Date.now()}.csv`
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  // Metadata the frontend can't get from a CSV body — read via response
  // headers instead of the old JSON wrapper, so the "Exported N companies…"
  // toast still works with a streamed response.
  res.setHeader('X-Export-Company-Count', String(companyCount))
  res.setHeader('X-Export-Property-Count', String(propertyCount))
  res.setHeader('Access-Control-Expose-Headers', 'X-Export-Company-Count, X-Export-Property-Count')

  res.write(`${CSV_COLUMNS.map((col) => csvEscape(col.header)).join(',')}\n`)

  for (let i = 0; i < allIds.length; i += EXPORT_BATCH_SIZE) {
    const batchIds = allIds.slice(i, i + EXPORT_BATCH_SIZE)
    const placeholders = batchIds.map((_, j) => `:id${j}`).join(',')
    const idParams = Object.fromEntries(batchIds.map((id, j) => [`id${j}`, id]))
    // FORCE INDEX here is load-bearing, not cosmetic — see the comment on
    // exportMasterData's own batch query for why: without it, MariaDB's
    // optimizer picks a full table scan over the obvious index for a large
    // IN-list, which at real scale turns a fast batch into a multi-second one.
    const [companies, properties] = await Promise.all([
      query(`SELECT * FROM companies FORCE INDEX (PRIMARY) WHERE id IN (${placeholders})`, idParams),
      query(`SELECT * FROM master_data FORCE INDEX (idx_md_company) WHERE company_id IN (${placeholders}) ORDER BY company_id, created_at ASC`, idParams),
    ])
    const companyById = Object.fromEntries(companies.map((c) => [c.id, c]))
    const propertiesByCompany = {}
    for (const m of properties) {
      if (!propertiesByCompany[m.company_id]) propertiesByCompany[m.company_id] = []
      propertiesByCompany[m.company_id].push(m)
    }

    let batchText = ''
    for (const id of batchIds) {
      const c = companyById[id]
      if (!c) continue
      const props = propertiesByCompany[id]?.length ? propertiesByCompany[id] : [null]
      for (const m of props) {
        batchText += `${CSV_COLUMNS.map((col) => csvEscape(col.get(c, m))).join(',')}\n`
      }
    }
    res.write(batchText)
  }

  res.end()

  // Best-effort — the download already completed from the client's point of
  // view, so a failure here must never try to write to `res` again.
  try {
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
       VALUES (:id, 'Company', 'export', :label, 'exported', :detail, :actor, :actorId)`,
      {
        id: newId('ACT'),
        label: `${companyCount} companies`,
        detail: `${req.user.name} exported ${companyCount} companies (${propertyCount} properties)`,
        actor: req.user.name,
        actorId: req.user.id,
      }
    )
  } catch (err) {
    console.error('[exportCompanies] failed to log export activity:', err)
  }
})

export const getCompany = asyncHandler(async (req, res) => {
  const rows = await query('SELECT * FROM companies WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!rows.length) return res.status(404).json({ error: 'Company not found' })
  const master = await query(
    'SELECT * FROM master_data WHERE company_id = :id ORDER BY created_at DESC',
    { id: req.params.id }
  )
  const contacts = await query(
    'SELECT * FROM contacts WHERE company_id = :id ORDER BY created_at DESC',
    { id: req.params.id }
  )

  // A company can now be converted to a Lead more than once over its
  // lifetime (each time it's Active again, e.g. after a Lead is ReOpened) —
  // so this is every Lead ever created from this company, newest first, not
  // just the single `companies.lead_id` pointer.
  const leads = await query(
    'SELECT * FROM leads WHERE company_id = :id ORDER BY created_at DESC',
    { id: req.params.id }
  )

  // Full company activity trail — each entry shows which user performed the action
  const companyActivities = await query(
    `SELECT * FROM activities
     WHERE module = 'Company' AND record_id = :id
     ORDER BY created_at DESC LIMIT 80`,
    { id: req.params.id }
  )

  // Per-property enriched-data diffs (module 'CompanyProperty', record_id =
  // the master_data row's own id) — logged by updateMasterDataBulk so each
  // property's change history can render nested inside that property's own
  // card on the Detail page instead of one company-wide list.
  let propertyActivities = []
  if (master.length) {
    const propIds = master.map((m) => m.id)
    const placeholders = propIds.map((_, i) => `:p${i}`).join(',')
    const propParams = Object.fromEntries(propIds.map((pid, i) => [`p${i}`, pid]))
    propertyActivities = await query(
      `SELECT * FROM activities
       WHERE module = 'CompanyProperty' AND record_id IN (${placeholders})
       ORDER BY created_at DESC LIMIT 300`,
      propParams
    )
  }

  const activities = [...companyActivities, ...propertyActivities]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

  // The companies table's own inventory_type/app_type/gam_partner/tier/
  // category/publisher_country columns are only ever set once, when the
  // company is first created from its FIRST uploaded property — later
  // uploads never update them (see upsertCompany's "kept as-is" comment).
  // The Detail page's summary must reflect every property, not just that
  // frozen first snapshot, so it's overlaid here with the same roll-up
  // listCompanies already uses.
  const e = aggregateRows(master)
  const company = {
    ...rows[0],
    inventory_type: (e.inventory_type || []).join(', ') || rows[0].inventory_type,
    app_type: (e.app_type || []).join(', ') || rows[0].app_type,
    gam_partner: (e.gam_partner || []).join(', ') || rows[0].gam_partner,
    tier: (e.tier || []).join(', ') || rows[0].tier,
    category: (e.category || []).join(', ') || rows[0].category,
    publisher_country: (e.publisher_country || []).join(', ') || rows[0].publisher_country,
  }

  res.json({ company, masterData: master, contacts, leads, activities })
})

/** Manual "Add Company" — standalone creation alongside the existing Master
 * Data upload pipeline. Pre-checks Seller Name (companies.seller_name is
 * UNIQUE at the DB level regardless) so a duplicate reads as a clear,
 * actionable message — "this company already exists, here it is" — instead
 * of a raw SQL duplicate-key error. */
export const createCompany = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const b = req.body || {}
  const sellerName = String(b.sellerName || '').trim()
  if (!sellerName) return res.status(400).json({ error: 'Company / Seller Name is required.' })

  const existing = await query(
    `SELECT id, seller_name FROM companies WHERE LOWER(seller_name) = LOWER(:seller) LIMIT 1`,
    { seller: sellerName }
  )
  if (existing.length) {
    return res.status(409).json({
      error: `A company named "${existing[0].seller_name}" already exists.`,
      existingCompany: existing[0],
    })
  }

  const id = newId('TM-SEL')
  await query(
    `INSERT INTO companies (
      id, seller_name, inventory_type, app_type, gam_partner, publisher_country, developer_company_url,
      app_website, tier, category, status, notes, created_by_id, created_by_name
    ) VALUES (
      :id, :sellerName, :inventoryType, :appType, :gamPartner, :publisherCountry, :developerCompanyUrl,
      :appWebsite, :tier, :category, 'Active', :notes, :uid, :uname
    )`,
    {
      id,
      sellerName,
      inventoryType: b.inventoryType || null,
      appType: b.appType || null,
      gamPartner: b.gamPartner || null,
      publisherCountry: b.publisherCountry || null,
      developerCompanyUrl: b.developerCompanyUrl || null,
      appWebsite: b.appWebsite || null,
      tier: b.tier || null,
      category: b.category || null,
      notes: b.notes || null,
      uid: req.user.id,
      uname: req.user.name,
    }
  )

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Company', :rid, :label, 'created', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'), rid: id, label: sellerName,
      detail: `${req.user.name} added company "${sellerName}"`,
      actor: req.user.name, actorId: req.user.id,
    }
  )

  const rows = await query('SELECT * FROM companies WHERE id = :id', { id })
  res.status(201).json({ company: rows[0] })
})

/** Downloadable .xlsx with just the bulk-*create* header row (company-level
 * fields only — no per-app/property columns, that's a Master Data upload). */
export const downloadCompanyCreateTemplate = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const ws = XLSX.utils.aoa_to_sheet([COMPANY_CREATE_TEMPLATE_HEADERS])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Companies')
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', 'attachment; filename="TapMind-Company-Create-Template.xlsx"')
  res.send(buffer)
})

/** Bulk "Add Company" — creates bare company records (no Master Data
 * property rows) from an uploaded sheet. Rows matching an existing Seller
 * Name are reported as skipped duplicates, not merged/overwritten. */
export const bulkCreateCompanies = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  if (!req.file) return res.status(400).json({ error: 'Upload an Excel file (.xlsx).' })

  const { records, errors: parseErrors } = parseCompanyCreateWorkbook(req.file.buffer)
  if (!records.length) {
    return res.status(400).json({
      error: 'No valid rows (Seller Name required).',
      parseErrors,
      errorCsv: parseErrors.length ? buildErrorCsv(parseErrors) : undefined,
      errorFileName: parseErrors.length ? 'company-bulk-create-errors.csv' : undefined,
    })
  }

  const { created, errors: insertErrors } = await insertCompanies(records, req.user)
  const combinedErrors = [...parseErrors, ...insertErrors]
  res.status(201).json({
    message: `Created ${created} new compan${created === 1 ? 'y' : 'ies'}.`
      + (combinedErrors.length ? ` ${combinedErrors.length} row(s) skipped — download the error file for details.` : ''),
    created,
    errorCsv: combinedErrors.length ? buildErrorCsv(combinedErrors) : undefined,
    errorFileName: combinedErrors.length ? 'company-bulk-create-errors.csv' : undefined,
  })
})

/** Create a Lead from a Company. A company can be converted more than once
 * over its lifetime — once it's blocked (status 'Converted to Lead'), it
 * stays blocked until a Lead against it is ReOpened (see updateLead), which
 * resets the company back to Active and makes it convertible again.
 *
 * `extra` carries the website "Get Started" form's qualification-question
 * answers (see server/src/services/websiteIngestService.js) — optional and
 * unused by the manual Convert-to-Lead flow below, which never passes it. */
export async function createLeadFromCompany(company, user, primaryContactId, extra = {}) {
  if (company.status === 'Converted to Lead') {
    const existing = company.lead_id
      ? await query('SELECT * FROM leads WHERE id = :id LIMIT 1', { id: company.lead_id })
      : []
    return { lead: existing[0] || null, created: false }
  }

  const leadId = newId('TM-LED')
  await query(
    `INSERT INTO leads (
      id, company_id, channel, seller_name, inventory_type, app_website, developer_company_url,
      publisher_country, tier, category, status, primary_contact_id,
      current_mediation_platform, monthly_ad_requests, preferred_integration_path, comment, lead_source,
      created_by_id, created_by_name
    ) VALUES (
      :id, :company_id, :channel, :seller_name, :inventory_type, :app_website, :developer_company_url,
      :publisher_country, :tier, :category, 'Lead - Assigned', :primaryContactId,
      :currentMediationPlatform, :monthlyAdRequests, :preferredIntegrationPath, :comment, :leadSource,
      :uid, :uname
    )`,
    {
      id: leadId,
      company_id: company.id,
      channel: extra.channel || null,
      seller_name: company.seller_name,
      inventory_type: company.inventory_type,
      app_website: company.app_website,
      developer_company_url: company.developer_company_url,
      publisher_country: company.publisher_country,
      tier: company.tier,
      category: company.category,
      primaryContactId: primaryContactId || null,
      currentMediationPlatform: extra.currentMediationPlatform || null,
      monthlyAdRequests: extra.monthlyAdRequests || null,
      preferredIntegrationPath: extra.preferredIntegrationPath || null,
      comment: extra.comment || null,
      leadSource: extra.leadSource || null,
      uid: user.id,
      uname: user.name,
    }
  )

  await query(
    `UPDATE contacts SET lead_id = :leadId WHERE company_id = :companyId AND (lead_id IS NULL OR lead_id = '')`,
    { leadId, companyId: company.id }
  )

  await query(
    `UPDATE companies SET lead_id = :leadId, status = 'Converted to Lead', updated_at = NOW() WHERE id = :id`,
    { leadId, id: company.id }
  )

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Lead', :rid, :label, 'created', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: leadId,
      label: company.seller_name,
      detail: `Company "${company.seller_name}" was converted to Lead ${leadId} by ${user.name}`,
      actor: user.name,
      actorId: user.id,
    }
  )
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Company', :rid, :label, 'converted', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: company.id,
      label: company.seller_name,
      detail: `${user.name} converted "${company.seller_name}" to Lead ${leadId}`,
      actor: user.name,
      actorId: user.id,
    }
  )

  const lead = await query('SELECT * FROM leads WHERE id = :id', { id: leadId })
  return { lead: lead[0], created: true }
}

/** Deprecated: channel no longer converts. Kept for compatibility. */
export const setCompanyChannel = asyncHandler(async (req, res) => {
  return res.status(400).json({
    error: 'Inbound/Outbound removed. Use Convert to Lead and assign to SDM or SDR.',
  })
})

/**
 * Convert Company → Lead. No SDM/SDR assignment here — the Lead is created
 * unassigned and picked up via the Lead module's own Assign action, same as
 * every other pipeline entity. Only the primary contact is selected here.
 * Body: { primaryContactId?: string }
 */
export const convertCompanyToLead = asyncHandler(async (req, res) => {
  // Convert to Lead is gated by TEAM, not the usual privileges matrix — only
  // Outreach (and Root) ever sees or can trigger this, regardless of what a
  // role's companies/leads privilege flags say.
  if (req.user.team !== 'Outreach' && !req.user.isRoot) {
    return res.status(403).json({ error: 'Only the Outreach team can convert a company to a lead.' })
  }
  const { primaryContactId, channel } = req.body || {}

  const companyRows = await query('SELECT * FROM companies WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!companyRows.length) return res.status(404).json({ error: 'Company not found' })
  const company = companyRows[0]
  if (company.status === 'Converted to Lead') {
    return res.status(400).json({ error: 'Company already converted to a Lead.', leadId: company.lead_id })
  }

  const companyContacts = await query(
    'SELECT id FROM contacts WHERE company_id = :id ORDER BY created_at ASC',
    { id: company.id }
  )
  if (companyContacts.length > 1 && !primaryContactId) {
    return res.status(400).json({ error: 'Select the primary contact for this company (multiple contacts found).' })
  }
  let resolvedPrimaryContactId = null
  if (primaryContactId) {
    if (!companyContacts.some((c) => c.id === primaryContactId)) {
      return res.status(400).json({ error: 'Selected primary contact does not belong to this company.' })
    }
    resolvedPrimaryContactId = primaryContactId
  } else if (companyContacts.length === 1) {
    resolvedPrimaryContactId = companyContacts[0].id
  }

  const { lead, created } = await createLeadFromCompany(company, req.user, resolvedPrimaryContactId, { channel: channel || null })
  res.status(created ? 201 : 200).json({
    lead,
    companyId: company.id,
    message: `Lead created from "${company.seller_name}".`,
  })
})

/** Counts, per table, how much wired pipeline data a set of Companies has —
 * used only to report what was removed in the response message, not to
 * decide whether to proceed (deleteCompany/deleteCompanyBulk always cascade). */
async function countWiredRecords(ids) {
  if (!ids.length) return { leads: 0, accounts: 0, deals: 0 }
  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  const [leadCount] = await query(`SELECT COUNT(*) AS c FROM leads WHERE company_id IN (${placeholders})`, params)
  const [accountCount] = await query(`SELECT COUNT(*) AS c FROM accounts WHERE company_id IN (${placeholders})`, params)
  const [dealCount] = await query(`SELECT COUNT(*) AS c FROM deals WHERE company_id IN (${placeholders})`, params)
  return { leads: Number(leadCount?.c || 0), accounts: Number(accountCount?.c || 0), deals: Number(dealCount?.c || 0) }
}

function wiredSuffix(counts) {
  const parts = []
  if (counts.leads) parts.push(`${counts.leads} Lead${counts.leads === 1 ? '' : 's'}`)
  if (counts.accounts) parts.push(`${counts.accounts} Account${counts.accounts === 1 ? '' : 's'}`)
  if (counts.deals) parts.push(`${counts.deals} Deal${counts.deals === 1 ? '' : 's'}`)
  return parts.length ? ` Also removed ${parts.join(', ')}.` : ''
}

/** Deletes a Company and everything wired to it — Master Data rows,
 * Contacts, POC delivery record, and (deliberately, per explicit
 * confirmation — same destructive rule as Master Data's own cascade
 * delete) any Lead/Account/Deal tied to it too. BA + Root only. */
export const deleteCompany = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'delete') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to delete Companies.' })
  }
  const rows = await query('SELECT id, seller_name FROM companies WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!rows.length) return res.status(404).json({ error: 'Company not found.' })
  const company = rows[0]

  const wired = await countWiredRecords([company.id])
  await query('DELETE FROM poc_company_deliveries WHERE company_id = :id', { id: company.id })
  await query('DELETE FROM leads WHERE company_id = :id', { id: company.id })
  await query('DELETE FROM accounts WHERE company_id = :id', { id: company.id })
  await query('DELETE FROM deals WHERE company_id = :id', { id: company.id })
  await query('DELETE FROM master_data WHERE company_id = :id', { id: company.id })
  await query('DELETE FROM contacts WHERE company_id = :id', { id: company.id })
  await query('DELETE FROM companies WHERE id = :id', { id: company.id })
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Company', :recordId, :label, 'deleted', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'), recordId: company.id, label: company.seller_name,
      detail: `${req.user.name} deleted Company ${company.id} (${company.seller_name}) and its wired Master Data/Contacts/Leads/Accounts/Deals`,
      actor: req.user.name, actorId: req.user.id,
    }
  )
  res.json({ message: `Deleted ${company.seller_name}.${wiredSuffix(wired)}` })
})

/** Bulk variant, same BA/Root gate and same cascade rules. Body: { ids: [...] }. */
export const deleteCompanyBulk = asyncHandler(async (req, res) => {
  if (!can(req.user, 'companies', 'delete') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to delete Companies.' })
  }
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : []
  if (!ids.length) return res.status(400).json({ error: 'Select at least one company to delete.' })

  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  const rows = await query(`SELECT id, seller_name FROM companies FORCE INDEX (PRIMARY) WHERE id IN (${placeholders})`, params)
  if (!rows.length) return res.status(404).json({ error: 'None of the selected companies were found.' })

  const delIds = rows.map((r) => r.id)
  const delPlaceholders = delIds.map((_, i) => `:id${i}`).join(',')
  const delParams = Object.fromEntries(delIds.map((id, i) => [`id${i}`, id]))
  const wired = await countWiredRecords(delIds)
  await query(`DELETE FROM poc_company_deliveries WHERE company_id IN (${delPlaceholders})`, delParams)
  await query(`DELETE FROM leads WHERE company_id IN (${delPlaceholders})`, delParams)
  await query(`DELETE FROM accounts WHERE company_id IN (${delPlaceholders})`, delParams)
  await query(`DELETE FROM deals WHERE company_id IN (${delPlaceholders})`, delParams)
  await query(`DELETE FROM master_data WHERE company_id IN (${delPlaceholders})`, delParams)
  await query(`DELETE FROM contacts WHERE company_id IN (${delPlaceholders})`, delParams)
  // Single-table DELETE doesn't support index hints in MySQL — see the same
  // note on deleteMasterDataBulk above for why the multi-table alias form is
  // used here purely to attach FORCE INDEX.
  await query(`DELETE t FROM companies t FORCE INDEX (PRIMARY) WHERE t.id IN (${delPlaceholders})`, delParams)

  for (let i = 0; i < rows.length; i += ACTIVITY_INSERT_BATCH_SIZE) {
    const batch = rows.slice(i, i + ACTIVITY_INSERT_BATCH_SIZE)
    const activityPlaceholders = batch.map((_, j) => `(:id${j}, 'Company', :recordId${j}, :label${j}, 'deleted', :detail${j}, :actor${j}, :actorId${j})`).join(',')
    const activityParams = {}
    batch.forEach((row, j) => {
      activityParams[`id${j}`] = newId('ACT')
      activityParams[`recordId${j}`] = row.id
      activityParams[`label${j}`] = row.seller_name
      activityParams[`detail${j}`] = `${req.user.name} bulk-deleted Company ${row.id} (${row.seller_name}) and its wired Master Data/Contacts/Leads/Accounts/Deals`
      activityParams[`actor${j}`] = req.user.name
      activityParams[`actorId${j}`] = req.user.id
    })
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id) VALUES ${activityPlaceholders}`,
      activityParams
    )
  }

  res.json({
    message: `Deleted ${rows.length} compan${rows.length === 1 ? 'y' : 'ies'}.${wiredSuffix(wired)}`,
  })
})
