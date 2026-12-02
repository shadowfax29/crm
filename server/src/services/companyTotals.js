import { getConnection } from '../config/db.js'
import { hasTable } from '../utils/schemaFeatures.js'

/**
 * company_totals — each company's summed DAU/MAU/Installs/Downloads/Rating
 * across all its Master Data properties, precomputed and indexed, so
 * Companies' "Top 10 by …" sort reads 10 rows from an index instead of
 * summing every property of every company.
 *
 * Same math as the old live query: only cells that are plain numbers count
 * (REGEXP '^[0-9]+(\.[0-9]+)?$'); a company with none gets 0.
 *
 * - syncCompanyTotals(): every minute, recomputes only companies whose
 *   properties changed since the last run.
 * - rebuildCompanyTotals(): full recompute (nightly, and shortly after any
 *   Master Data delete — deletes leave no updated_at trail to sync from).
 */
// Must match NUMERIC_FILTER_COLUMNS' columns in masterController.js (not
// imported from there to avoid a circular import).
const COLUMNS = ['dau', 'mau', 'last_30_days_downloads', 'installs', 'rating']
const BATCH = 500
let running = null
let fullRebuildRequested = false

export function companyTotalsReady() {
  return hasTable('company_totals') && hasTable('facet_sync')
}

export function requestFullTotalsRebuild() {
  fullRebuildRequested = true
}

export function takeFullTotalsRebuildRequest() {
  const v = fullRebuildRequested
  fullRebuildRequested = false
  return v
}

const sumExpr = (col) =>
  `COALESCE(SUM(CASE WHEN m.${col} REGEXP '^[0-9]+(\\\\.[0-9]+)?$' THEN CAST(REPLACE(m.${col}, ',', '') AS DECIMAL(20,4)) END), 0)`

const selectTotals = (whereSql) => `
  SELECT m.company_id, ${COLUMNS.map(sumExpr).join(', ')}, NOW()
  FROM master_data m
  WHERE m.company_id IS NOT NULL ${whereSql}
  GROUP BY m.company_id`

async function withJobConnection(fn) {
  const conn = await getConnection()
  try {
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED')
    return await fn(conn)
  } finally {
    conn.release()
  }
}

export async function syncCompanyTotals() {
  if (!companyTotalsReady()) return 0
  if (running) return running
  running = withJobConnection(async (conn) => {
    const [[row]] = await conn.query("SELECT synced_until FROM facet_sync WHERE source = 'company_totals'")
    if (!row?.synced_until) return 0
    const [[{ now }]] = await conn.query('SELECT NOW() AS now')
    const [changed] = await conn.query(
      `SELECT DISTINCT company_id AS id FROM master_data
       WHERE updated_at >= ? - INTERVAL 2 MINUTE AND company_id IS NOT NULL`,
      [row.synced_until]
    )
    for (let i = 0; i < changed.length; i += BATCH) {
      const ids = changed.slice(i, i + BATCH).map((r) => r.id)
      await conn.query(
        `REPLACE INTO company_totals (company_id, ${COLUMNS.join(', ')}, updated_at) ${selectTotals('AND m.company_id IN (?)')}`,
        [ids]
      )
    }
    await conn.query("UPDATE facet_sync SET synced_until = ? WHERE source = 'company_totals'", [now])
    return changed.length
  }).finally(() => { running = null })
  return running
}

export async function rebuildCompanyTotals() {
  if (!companyTotalsReady()) return
  while (running) await running.catch(() => {})
  running = withJobConnection(async (conn) => {
    const [[{ startedAt }]] = await conn.query('SELECT NOW() AS startedAt')
    await conn.query('DROP TABLE IF EXISTS company_totals_new')
    await conn.query('CREATE TABLE company_totals_new LIKE company_totals')
    await conn.query(`INSERT INTO company_totals_new (company_id, ${COLUMNS.join(', ')}, updated_at) ${selectTotals('')}`)
    await conn.query('RENAME TABLE company_totals TO company_totals_old, company_totals_new TO company_totals')
    await conn.query('DROP TABLE company_totals_old')
    await conn.query(
      `INSERT INTO facet_sync (source, synced_until, full_built_at) VALUES ('company_totals', ?, NOW())
       ON DUPLICATE KEY UPDATE synced_until = VALUES(synced_until), full_built_at = NOW()`,
      [startedAt]
    )
  }).finally(() => { running = null })
  return running
}

export { COLUMNS as COMPANY_TOTAL_COLUMNS }
