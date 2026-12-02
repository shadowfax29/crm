import { getConnection, query } from '../config/db.js'
import { hasTable } from '../utils/schemaFeatures.js'

/**
 * facet_values — every distinct value of every filterable column, kept in its
 * own small table so filter dropdowns never scan master_data/companies again.
 *
 * - syncFacets(): every minute, adds values from rows CHANGED since the last
 *   sync (range scan on the updated_at index — cost grows with the number of
 *   edits, not with table size).
 * - rebuildFacets(): nightly full rebuild (also drops values whose rows were
 *   deleted). Built into a side table and swapped in atomically, so readers
 *   never see a half-built list.
 *
 * Values longer than 255 characters are skipped (a dropdown can't usefully
 * show them, and a truncated value would never match the filter).
 */
export const FACET_SOURCES = {
  md: {
    table: 'master_data',
    columns: [
      'lead_assigned_by', 'provided_to', 'inventory_type', 'domain_bundle_id', 'app_name', 'app_website',
      'ads_txt_url', 'developer_company_url', 'publisher_country', 'dau', 'mau', 'last_30_days_downloads',
      'mediation', 'top_3_countries', 'in_app_purchase', 'contains_ads', 'category', 'active_status',
      'installs', 'tier', 'rating', 'reviews', 'content_rating', 'using_gam', 'app_type', 'gam_partner',
      'sdk_adapters',
    ],
  },
  companies: {
    table: 'companies',
    columns: [
      'status', 'created_by_name', 'inventory_type', 'publisher_country', 'tier', 'category',
      'app_website', 'app_type', 'gam_partner',
    ],
  },
  contacts: {
    table: 'contacts',
    columns: ['poc_country', 'designation'],
  },
}

const MAX_LEN = 255
let running = null

export function facetStoreReady() {
  return hasTable('facet_values') && hasTable('facet_sync')
}

/** Rows shaped like the old `SELECT DISTINCT col AS v ... ORDER BY v LIMIT n`. */
export async function readFacet(source, column, limit = 500) {
  return query(
    `SELECT v FROM facet_values WHERE source = :source AND col = :column ORDER BY v LIMIT ${Number(limit)}`,
    { source, column }
  )
}

async function withJobConnection(fn) {
  const conn = await getConnection()
  try {
    // READ COMMITTED: INSERT ... SELECT then takes no shared locks on the
    // source rows, so these jobs never block users' writes.
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED')
    return await fn(conn)
  } finally {
    conn.release()
  }
}

function insertDistinctSql(target, source, table, column, sinceClause) {
  return `INSERT IGNORE INTO ${target} (source, col, v)
    SELECT '${source}', '${column}', ${column} FROM ${table}
    WHERE ${column} IS NOT NULL AND ${column} <> '' AND CHAR_LENGTH(${column}) <= ${MAX_LEN}${sinceClause}
    GROUP BY ${column}`
}

/** Adds values from rows changed since the last sync. Returns rows added. */
export async function syncFacets() {
  if (!facetStoreReady()) return 0
  if (running) return running
  running = withJobConnection(async (conn) => {
    let added = 0
    for (const [source, { table, columns }] of Object.entries(FACET_SOURCES)) {
      const [[syncRow]] = await conn.query('SELECT synced_until FROM facet_sync WHERE source = ?', [source])
      if (!syncRow?.synced_until) continue // never fully built yet — the rebuild handles it
      const [[{ now }]] = await conn.query('SELECT NOW() AS now')
      for (const column of columns) {
        // 2-minute overlap: rows committed slightly out of order are still caught.
        const [r] = await conn.query(
          insertDistinctSql('facet_values', source, table, column, ' AND updated_at >= ? - INTERVAL 2 MINUTE'),
          [syncRow.synced_until]
        )
        added += r.affectedRows || 0
      }
      await conn.query('UPDATE facet_sync SET synced_until = ? WHERE source = ?', [now, source])
    }
    return added
  }).finally(() => { running = null })
  return running
}

/** Full rebuild into a side table, then an atomic swap. */
export async function rebuildFacets() {
  if (!facetStoreReady()) return
  while (running) await running.catch(() => {})
  running = withJobConnection(async (conn) => {
    const [[{ startedAt }]] = await conn.query('SELECT NOW() AS startedAt')
    await conn.query('DROP TABLE IF EXISTS facet_values_new')
    await conn.query('CREATE TABLE facet_values_new LIKE facet_values')
    for (const [source, { table, columns }] of Object.entries(FACET_SOURCES)) {
      for (const column of columns) {
        await conn.query(insertDistinctSql('facet_values_new', source, table, column, ''))
      }
    }
    await conn.query('RENAME TABLE facet_values TO facet_values_old, facet_values_new TO facet_values')
    await conn.query('DROP TABLE facet_values_old')
    // Anything changed while the rebuild ran is picked up by the next sync.
    for (const source of Object.keys(FACET_SOURCES)) {
      await conn.query(
        `INSERT INTO facet_sync (source, synced_until, full_built_at) VALUES (?, ?, NOW())
         ON DUPLICATE KEY UPDATE synced_until = VALUES(synced_until), full_built_at = NOW()`,
        [source, startedAt]
      )
    }
  }).finally(() => { running = null })
  return running
}
