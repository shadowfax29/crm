/**
 * Performance migration for large data (millions of rows). Safe to run any
 * number of times — every step is skipped if already done.
 *
 *   cd server && npm run db:perf
 *
 * Steps:
 *  1. B-tree indexes for "newest first" lists, date filters, joins.
 *     Built online (reads + writes keep working).
 *  2. Full-text search indexes (word / prefix search). The FIRST full-text
 *     index on a table rebuilds that table: reads keep working, writes to
 *     that table wait until it finishes (minutes on master_data/activities)
 *     — run outside working hours.
 *  3. facet_values / facet_sync / company_totals tables, then their first
 *     full build (see services/facetStore.js, services/companyTotals.js).
 *
 * The app detects each piece automatically (utils/schemaFeatures.js) — no
 * restart needed afterwards.
 */
import { getConnection, query } from '../config/db.js'
import { refreshSchemaFeatures } from '../utils/schemaFeatures.js'
import { rebuildFacets } from '../services/facetStore.js'
import { rebuildCompanyTotals } from '../services/companyTotals.js'

const BTREE = [
  ['master_data', 'idx_md_created_at', '(created_at)'],
  ['master_data', 'idx_md_updated_at', '(updated_at)'],
  ['master_data', 'idx_md_company_created', '(company_id, created_at)'],
  ['companies', 'idx_companies_created_at', '(created_at)'],
  ['companies', 'idx_companies_updated_at', '(updated_at)'],
  ['contacts', 'idx_contacts_created_at', '(created_at)'],
  ['contacts', 'idx_contacts_updated_at', '(updated_at)'],
  ['contacts', 'idx_contacts_first_name', '(first_name)'],
  ['activities', 'idx_act_created_at', '(created_at)'],
  ['activities', 'idx_act_action', '(action)'],
  ['leads', 'idx_leads_updated_at', '(updated_at)'],
  ['leads', 'idx_leads_company', '(company_id)'],
]

// Column lists must match the MATCH(...) lists used in the controllers.
const FULLTEXT = [
  ['companies', 'ft_companies_search', '(seller_name, id, category)'],
  ['contacts', 'ft_contacts_search', '(first_name, last_name, email, contact_no, designation, linkedin_id)'],
  ['master_data', 'ft_md_search', '(seller_name, app_name, domain_bundle_id, company_id, category, gam_partner)'],
  ['activities', 'ft_act_search', '(detail, record_label, actor, record_id)'],
]

const TABLES = [
  `CREATE TABLE IF NOT EXISTS facet_values (
     source VARCHAR(32) NOT NULL,
     col VARCHAR(64) NOT NULL,
     v VARCHAR(255) NOT NULL,
     PRIMARY KEY (source, col, v)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
  `CREATE TABLE IF NOT EXISTS facet_sync (
     source VARCHAR(32) NOT NULL PRIMARY KEY,
     synced_until DATETIME NULL,
     full_built_at DATETIME NULL
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
  `CREATE TABLE IF NOT EXISTS company_totals (
     company_id VARCHAR(64) NOT NULL PRIMARY KEY,
     dau DECIMAL(24,4) NOT NULL DEFAULT 0,
     mau DECIMAL(24,4) NOT NULL DEFAULT 0,
     last_30_days_downloads DECIMAL(24,4) NOT NULL DEFAULT 0,
     installs DECIMAL(24,4) NOT NULL DEFAULT 0,
     rating DECIMAL(24,4) NOT NULL DEFAULT 0,
     updated_at DATETIME NULL,
     KEY idx_ct_dau (dau), KEY idx_ct_mau (mau), KEY idx_ct_l30 (last_30_days_downloads),
     KEY idx_ct_installs (installs), KEY idx_ct_rating (rating)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
]

async function indexExists(table, name) {
  const rows = await query(
    `SELECT 1 FROM information_schema.statistics
     WHERE table_schema = DATABASE() AND table_name = :table AND index_name = :name LIMIT 1`,
    { table, name }
  )
  return rows.length > 0
}

const secs = (t) => `${((Date.now() - t) / 1000).toFixed(1)}s`

async function main() {
  console.log('== 1/3 B-tree indexes (online)')
  for (const [table, name, cols] of BTREE) {
    if (await indexExists(table, name)) { console.log(`   skip  ${table}.${name}`); continue }
    const t = Date.now()
    await query(`ALTER TABLE ${table} ADD INDEX ${name} ${cols}, ALGORITHM=INPLACE, LOCK=NONE`)
    console.log(`   added ${table}.${name} ${cols} in ${secs(t)}`)
  }

  console.log('== 2/3 Full-text search indexes')
  const conn = await getConnection()
  try {
    // Stopwords off for these indexes: "com", "www", "in", "app"-style words
    // are exactly what people search for in bundle ids / URLs / names.
    await conn.query('SET SESSION innodb_ft_enable_stopword = OFF')
    for (const [table, name, cols] of FULLTEXT) {
      if (await indexExists(table, name)) { console.log(`   skip  ${table}.${name}`); continue }
      const t = Date.now()
      await conn.query(`ALTER TABLE ${table} ADD FULLTEXT INDEX ${name} ${cols}`)
      console.log(`   added ${table}.${name} in ${secs(t)}`)
    }
  } finally {
    conn.release()
  }

  console.log('== 3/3 Summary tables')
  for (const sql of TABLES) await query(sql)
  await refreshSchemaFeatures()
  let t = Date.now()
  await rebuildFacets()
  console.log(`   facet_values built in ${secs(t)}`)
  t = Date.now()
  await rebuildCompanyTotals()
  console.log(`   company_totals built in ${secs(t)}`)

  const [fv] = await query('SELECT COUNT(*) AS n FROM facet_values')
  const [ct] = await query('SELECT COUNT(*) AS n FROM company_totals')
  console.log(`Done. facet_values=${fv.n} rows, company_totals=${ct.n} rows`)
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
