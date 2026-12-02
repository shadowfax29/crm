import { query } from '../config/db.js'

// Fields that get summed across all of a company's uploaded Master Data
// properties (e.g. DAU 3000 + 2000 across two properties = 5000 total).
export const NUMERIC_FIELDS = ['dau', 'mau', 'last_30_days_downloads', 'installs']

// Fields that get combined into a deduped list of every distinct value seen
// across a company's properties (e.g. two properties on different mediation
// platforms -> both show up, not just the most recent one).
export const COMBINE_FIELDS = [
  'inventory_type', 'app_type', 'mediation', 'sdk_adapters', 'gam_partner',
  'top_3_countries', 'contains_ads', 'active_status', 'tier', 'using_gam',
  'lead_assigned_by', 'category', 'publisher_country',
]

export const FIELD_LABELS = {
  dau: 'DAU',
  mau: 'MAU',
  last_30_days_downloads: 'Last 30 Days Downloads',
  installs: 'LifeTime Installs',
  inventory_type: 'Inventory Type',
  app_type: 'OS Type',
  mediation: 'Mediation Platform',
  sdk_adapters: 'ThirdParty SDK',
  gam_partner: 'GAM Partner',
  top_3_countries: 'Top 3 Countries',
  contains_ads: 'Contains Ads',
  active_status: 'Active Status',
  tier: 'Tier',
  using_gam: 'Using GAM',
  lead_assigned_by: 'Uploaded By',
  category: 'Category',
  publisher_country: 'HQ Country',
}

// Fields that can legitimately hold more than one value inside a single
// property's own cell (e.g. one app running several mediation partners) —
// diffed as added/removed when a specific property is edited.
export const MULTI_VALUE_FIELDS = ['mediation', 'sdk_adapters', 'gam_partner', 'top_3_countries']

// Fields that are a single choice per property (Tier, Active Status, etc.) —
// a property's own value is never really a set, so these are diffed as
// "changed from X to Y" rather than added/removed. Diffing them as
// added/removed against a *company-wide* combined set (the old behavior)
// produced confusing messages like "Using GAM: removed No" with no mention
// of what it changed to.
export const ENUM_FIELDS = ['inventory_type', 'contains_ads', 'active_status', 'tier', 'using_gam']

function splitValues(raw) {
  if (raw == null || raw === '') return []
  return String(raw).split(/\s*[/,&]\s*/).map((p) => p.trim()).filter(Boolean)
}

function cleanNumeric(raw) {
  if (raw == null) return 0
  const n = Number(String(raw).replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? n : 0
}

function compactNumber(num) {
  if (num >= 1_000_000_000) return `${trimDecimal(num / 1_000_000_000)}B`
  if (num >= 1_000_000) return `${trimDecimal(num / 1_000_000)}M`
  if (num >= 1_000) return `${trimDecimal(num / 1_000)}k`
  return String(num)
}
function trimDecimal(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

/** Pure aggregation over a set of master_data rows for one company — numeric
 * fields summed, everything else combined into a sorted, deduped list of
 * distinct values (cells that already list multiple values via "/", "," or
 * "&" are split first). */
export function aggregateRows(rows) {
  const snapshot = { propertyCount: rows.length }
  for (const f of NUMERIC_FIELDS) {
    snapshot[f] = rows.reduce((sum, r) => sum + cleanNumeric(r[f]), 0)
  }
  for (const f of COMBINE_FIELDS) {
    const set = new Set()
    for (const r of rows) {
      splitValues(r[f]).forEach((p) => set.add(p))
    }
    snapshot[f] = [...set].sort((a, b) => a.localeCompare(b))
  }
  return snapshot
}

const SELECT_FIELDS = [...NUMERIC_FIELDS, ...COMBINE_FIELDS, 'company_id'].join(', ')

/** Enriched snapshot for a single company — used to diff before/after a new
 * property is added (see diffOnNewProperty below). */
export async function computeEnrichedSnapshot(companyId) {
  const rows = await query(`SELECT ${SELECT_FIELDS} FROM master_data WHERE company_id = :companyId`, { companyId })
  return aggregateRows(rows)
}

// listCompanies calls this with every id on the current page — and "Rows
// per page" now goes up to 5000 (src/components/ui/Pagination.jsx). One IN
// (...) clause sized to the whole page has the same problem the Company
// export had at scale: too many named placeholders in one query, slow to
// plan. Batched the same way, in bounded chunks regardless of page size.
const ENRICH_BATCH_SIZE = 500

/** Batched version for list pages — one query for every company on the
 * current page instead of one query per row. Returns { [companyId]: snapshot }. */
export async function computeEnrichedSnapshotsForCompanies(companyIds) {
  if (!companyIds.length) return {}
  // Batches are independent of each other — running them one at a time was
  // the other half of the "5000 rows/page" timeout (10 sequential round
  // trips at the default page size instead of the cost of the slowest one).
  const batches = []
  for (let i = 0; i < companyIds.length; i += ENRICH_BATCH_SIZE) {
    batches.push(companyIds.slice(i, i + ENRICH_BATCH_SIZE))
  }
  const batchResults = await Promise.all(batches.map((batch) => {
    const placeholders = batch.map((_, j) => `:id${j}`).join(',')
    const params = Object.fromEntries(batch.map((id, j) => [`id${j}`, id]))
    return query(`SELECT ${SELECT_FIELDS} FROM master_data WHERE company_id IN (${placeholders})`, params)
  }))
  const rows = batchResults.flat()
  const byCompany = {}
  for (const id of companyIds) byCompany[id] = []
  for (const r of rows) {
    if (!byCompany[r.company_id]) byCompany[r.company_id] = []
    byCompany[r.company_id].push(r)
  }
  const result = {}
  for (const id of companyIds) result[id] = aggregateRows(byCompany[id] || [])
  return result
}

/** Human-readable change log lines between two states of the SAME property
 * (one master_data row, before vs. after an edit) — used by the Company
 * module's bulk-update flow. Every message says both the previous and new
 * value, e.g.:
 *   "DAU increased from 5k to 10k"
 *   "Mediation Platform: added Unity"
 *   "Mediation Platform: removed AdMob"
 *   "Using GAM: changed from No to Yes"
 *   "Tier: set to Tier1" (was empty) */
export function diffPropertyFields(before, after) {
  const messages = []
  for (const f of NUMERIC_FIELDS) {
    const b = cleanNumeric(before[f])
    const a = cleanNumeric(after[f])
    if (b !== a) {
      const dir = a > b ? 'increased' : 'decreased'
      messages.push(`${FIELD_LABELS[f]} ${dir} from ${compactNumber(b)} to ${compactNumber(a)}`)
    }
  }
  for (const f of MULTI_VALUE_FIELDS) {
    const beforeList = splitValues(before[f])
    const afterList = splitValues(after[f])
    const beforeSet = new Set(beforeList)
    const afterSet = new Set(afterList)
    const added = afterList.filter((v) => !beforeSet.has(v))
    const removed = beforeList.filter((v) => !afterSet.has(v))
    if (added.length) messages.push(`${FIELD_LABELS[f]}: added ${added.join(', ')}`)
    if (removed.length) messages.push(`${FIELD_LABELS[f]}: removed ${removed.join(', ')}`)
  }
  for (const f of ENUM_FIELDS) {
    const b = before[f] || ''
    const a = after[f] || ''
    if (b === a) continue
    if (!b) messages.push(`${FIELD_LABELS[f]}: set to ${a}`)
    else if (!a) messages.push(`${FIELD_LABELS[f]}: cleared (was ${b})`)
    else messages.push(`${FIELD_LABELS[f]}: changed from ${b} to ${a}`)
  }
  return messages
}

/** Human-readable change lines for when a brand-new property is added to a
 * company that already has others — the company-wide rollup (see
 * aggregateRows) can only grow when a row is inserted, so every message here
 * is "increased"/"added", never "decreased"/"removed" (that phrasing is only
 * meaningful for diffPropertyFields, which compares one property against its
 * own earlier self). Logged against the new property's own id so it still
 * displays nested inside that property's card, e.g.:
 *   "DAU increased from 5k to 10k"
 *   "Mediation Platform: added Unity" */
export function diffOnNewProperty(before, after) {
  const messages = []
  for (const f of NUMERIC_FIELDS) {
    const b = before[f] || 0
    const a = after[f] || 0
    if (a > b) messages.push(`${FIELD_LABELS[f]} increased from ${compactNumber(b)} to ${compactNumber(a)}`)
  }
  for (const f of COMBINE_FIELDS) {
    const beforeSet = new Set(before[f] || [])
    const added = (after[f] || []).filter((v) => !beforeSet.has(v))
    if (added.length) messages.push(`${FIELD_LABELS[f]}: added ${added.join(', ')}`)
  }
  return messages
}
