import { query } from '../config/db.js'
import { cached } from './cache.js'
import { requestContext } from './requestContext.js'

const COUNT_TTL_MS = 60 * 1000
// The count must never be what makes a page fail: it gets its own short
// cap, and if an exact count would take longer (a very broad filter over
// millions of rows) the caller shows an estimate instead (see
// utils/pagination.js estimateTotal).
const COUNT_MAX_STATEMENT_SEC = 8

/**
 * COUNT(*) totals for big tables, cached for a minute per (query, params).
 * Page 1 → page 2 → page 3 of the same filter reuses one count instead of
 * re-counting hundreds of thousands of rows on every click. Any write drops
 * all cached counts (middleware/cacheInvalidation.js), so totals are exact
 * right after a create/update/delete/upload.
 *
 * `sql` must select a single column aliased `total`. Returns null when an
 * exact count would take too long.
 */
export async function cachedCount(table, sql, params = {}) {
  const key = `count:${table}:${sql}:${JSON.stringify(params)}`
  const ctx = requestContext.getStore() || {}
  try {
    return await cached(key, COUNT_TTL_MS, () =>
      requestContext.run({ ...ctx, maxStatementSec: COUNT_MAX_STATEMENT_SEC }, async () => {
        const rows = await query(sql, params)
        return Number(rows[0]?.total || 0)
      }), { staleMs: 0 })
  } catch (err) {
    if (err.errno === 1969) return null // too slow to count exactly — caller estimates
    throw err
  }
}
