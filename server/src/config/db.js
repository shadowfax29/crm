import dotenv from 'dotenv'
import mysql from 'mysql2/promise'
import path from 'path'
import { fileURLToPath } from 'url'
import { requestContext } from '../utils/requestContext.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

const baseConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'tapmind_crm',
  waitForConnections: true,
  namedPlaceholders: true,
  dateStrings: true,
  enableKeepAlive: true,
  connectTimeout: 10000,
}

// Main pool — every module's list/detail/write traffic.
const pool = mysql.createPool({
  ...baseConfig,
  connectionLimit: Number(process.env.DB_POOL_SIZE || 20),
})

// Dedicated pool for login / session checks / 2FA. Kept separate so heavy
// pages (Master Data, Companies, Dashboard, exports) can saturate the main
// pool without ever making a login or the per-request session check wait in
// line behind them — the root cause of the "server took too long" login
// timeouts.
const authPool = mysql.createPool({
  ...baseConfig,
  connectionLimit: Number(process.env.DB_AUTH_POOL_SIZE || 5),
})

// NOW()/CURRENT_TIMESTAMP default columns (activities.created_at, *.updated_at,
// etc.) follow the DB server's SESSION time_zone, which MySQL/MariaDB default to
// 'SYSTEM' — i.e. whatever OS timezone the host box happens to have. Local dev
// boxes are usually IST already, masking this, but a production EC2 instance is
// commonly UTC (or another zone entirely), so those timestamps silently drift
// from IST with no conversion anywhere on read. Pin every pooled connection to
// IST explicitly (numeric offset, not a named zone, since named zones need the
// mysql.time_zone tables populated via mysql_tzinfo_to_sql — not guaranteed on a
// fresh MariaDB install) so NOW()/CURRENT_TIMESTAMP always resolve in IST
// regardless of host OS clock/timezone.
for (const p of [pool, authPool]) {
  p.on('connection', (connection) => {
    connection.query("SET time_zone = '+05:30'")
  })
}

const SELECT_RE = /^\s*\(?\s*SELECT\b/i

/**
 * Runs a statement on the right pool for the current request.
 *
 * - Requests under /api/auth use the dedicated auth pool.
 * - SELECTs get a server-side time cap (MariaDB max_statement_time) taken
 *   from the request context (see middleware/requestContext). When the
 *   browser has long given up, the DB stops working on the abandoned query
 *   instead of piling up behind it. Writes are never capped, and neither are
 *   background jobs/exports/uploads (no cap in their context).
 */
export async function query(sql, params) {
  const ctx = requestContext.getStore()
  const target = ctx?.pool === 'auth' ? authPool : pool
  const maxSec = ctx?.maxStatementSec
  const finalSql = maxSec > 0 && SELECT_RE.test(sql)
    ? `SET STATEMENT max_statement_time=${Number(maxSec)} FOR ${sql}`
    : sql
  const [rows] = await target.execute(finalSql, params)
  return rows
}

/** Always uses the auth pool — for the session check every request makes. */
export async function authQuery(sql, params) {
  const [rows] = await authPool.execute(sql, params)
  return rows
}

export async function getConnection() {
  return pool.getConnection()
}

export default pool
