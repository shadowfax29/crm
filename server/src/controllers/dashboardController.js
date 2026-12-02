import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { cached } from '../utils/cache.js'

// Same numbers for every user, and ~13 queries (several over 500k+ rows) per
// load — computed once per minute per date range and shared, refreshed in
// the background after that (users get the previous numbers instantly while
// it recomputes). Writes mark it stale; bulk uploads drop it outright
// (middleware/cacheInvalidation.js).
const DASHBOARD_TTL_MS = 60 * 1000
const DASHBOARD_STALE_MS = 30 * 60 * 1000

/** Dashboard — uploaded Master Data / Company / Contact / pipeline metrics */
export const dashboard = asyncHandler(async (req, res) => {
  const { from, to } = req.query
  res.json(await cached(`dashboard:${from || ''}:${to || ''}`, DASHBOARD_TTL_MS, () => computeDashboard(from, to), { staleMs: DASHBOARD_STALE_MS }))
})

async function computeDashboard(from, to) {
  const dateWhere = from && to ? ' WHERE created_at >= :from AND created_at <= :to' : ''
  const dateParams = from && to ? { from, to: `${to} 23:59:59` } : {}

  const md = await query(`SELECT COUNT(*) AS c FROM master_data${dateWhere}`, dateParams)
  const companies = await query(`SELECT COUNT(*) AS c FROM companies${dateWhere}`, dateParams)
  const contacts = await query(`SELECT COUNT(*) AS c FROM contacts${dateWhere}`, dateParams)
  const inbound = await query(`SELECT COUNT(*) AS c FROM companies WHERE channel = 'Inbound'${dateWhere ? ' AND created_at >= :from AND created_at <= :to' : ''}`, dateParams)
  const outbound = await query(`SELECT COUNT(*) AS c FROM companies WHERE channel = 'Outbound'${dateWhere ? ' AND created_at >= :from AND created_at <= :to' : ''}`, dateParams)
  const leads = await query(`SELECT COUNT(*) AS c FROM leads${dateWhere}`, dateParams)
  const accounts = await query(`SELECT COUNT(*) AS c FROM accounts${dateWhere}`, dateParams)
  const deals = await query(`SELECT COUNT(*) AS c FROM deals${dateWhere}`, dateParams)
  const ios = await query(`SELECT COUNT(*) AS c FROM insertion_orders${dateWhere}`, dateParams)
  // Meetings count by their scheduled date_time (not created_at) — matches
  // "meetings happening in this range", which is what the date filter means here.
  const meetingsDateWhere = from && to ? ' WHERE date_time >= :from AND date_time <= :to' : ''
  const meetings = await query(`SELECT COUNT(*) AS c FROM meetings${meetingsDateWhere}`, dateParams)

  const batches = await query(
    `SELECT id, uploaded_by_name, file_name, total_rows, success_rows, failed_rows, created_at
     FROM upload_batches ORDER BY created_at DESC LIMIT 10`
  )

  const recentMaster = await query(
    `SELECT id, seller_name, app_name, inventory_type, publisher_country, company_id, created_at
     FROM master_data ORDER BY created_at DESC LIMIT 8`
  )

  const byInventory = await query(
    `SELECT COALESCE(inventory_type, 'Unknown') AS label, COUNT(*) AS count
     FROM master_data GROUP BY inventory_type ORDER BY count DESC LIMIT 8`
  )

  return {
    metrics: {
      masterDataRows: Number(md[0]?.c || 0),
      companies: Number(companies[0]?.c || 0),
      contacts: Number(contacts[0]?.c || 0),
      inboundCompanies: Number(inbound[0]?.c || 0),
      outboundCompanies: Number(outbound[0]?.c || 0),
      leads: Number(leads[0]?.c || 0),
      accounts: Number(accounts[0]?.c || 0),
      deals: Number(deals[0]?.c || 0),
      insertionOrders: Number(ios[0]?.c || 0),
      meetings: Number(meetings[0]?.c || 0),
    },
    byInventory,
    recentBatches: batches,
    recentMaster,
  }
}

export const health = asyncHandler(async (_req, res) => {
  await query('SELECT 1 AS ok')
  res.json({ ok: true, service: 'tapmind-crm-api', phase: 2, model: 'company-first' })
})
