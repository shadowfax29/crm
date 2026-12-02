import dotenv from 'dotenv'
import mysql from 'mysql2/promise'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'tapmind_crm',
  waitForConnections: true,
  connectionLimit: 10,
  namedPlaceholders: true,
  dateStrings: true,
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
pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+05:30'")
})

export async function query(sql, params) {
  const [rows] = await pool.execute(sql, params)
  return rows
}

export async function getConnection() {
  return pool.getConnection()
}

export default pool
