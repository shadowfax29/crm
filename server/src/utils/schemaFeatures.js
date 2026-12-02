import { query } from '../config/db.js'

/**
 * Which performance structures from src/seed/perfMigration.js exist right now
 * (full-text indexes, facet_values, company_totals). Code checks these and
 * falls back to the old query shape when something is missing, so the app
 * works identically before, during and after the migration — no restart
 * needed once it has run (re-checked every couple of minutes).
 */
const state = { fulltext: new Set(), tables: new Set(), loadedAt: 0 }
const REFRESH_MS = 2 * 60 * 1000
let loading = null

async function load() {
  const [ft, tables] = await Promise.all([
    query(
      `SELECT DISTINCT index_name AS n FROM information_schema.statistics
       WHERE table_schema = DATABASE() AND index_type = 'FULLTEXT'`
    ),
    query(
      `SELECT table_name AS n FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name IN ('facet_values', 'facet_sync', 'company_totals')`
    ),
  ])
  state.fulltext = new Set(ft.map((r) => r.n))
  state.tables = new Set(tables.map((r) => r.n))
  state.loadedAt = Date.now()
}

/** Call before reading flags in a request; cheap (refreshes in the background). */
export async function ensureSchemaFeatures() {
  if (!state.loadedAt) {
    loading = loading || load().finally(() => { loading = null })
    await loading
  } else if (Date.now() - state.loadedAt > REFRESH_MS && !loading) {
    loading = load().catch(() => {}).finally(() => { loading = null })
  }
}

export function hasFulltext(indexName) {
  return state.fulltext.has(indexName)
}

export function hasTable(name) {
  return state.tables.has(name)
}

export function refreshSchemaFeatures() {
  state.loadedAt = 0
  return ensureSchemaFeatures()
}
