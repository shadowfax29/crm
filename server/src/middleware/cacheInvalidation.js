import { invalidate, markStale } from '../utils/cache.js'
import { syncNow } from '../services/backgroundJobs.js'
import { requestFullTotalsRebuild } from '../services/companyTotals.js'

// POSTs that only read (exports, previews) — nothing to invalidate.
const READ_ONLY_POST_RE = /\/(export|preview|download)\b/i
const BULK_RE = /(bulk|upload|import)/i

/**
 * After a successful write (POST/PUT/PATCH/DELETE):
 * - Row counts are dropped, so totals are exact right away.
 * - Dashboard numbers refresh in the background (at most once a minute
 *   however many edits happen).
 * - Bulk uploads/updates sync new filter values immediately; ordinary edits
 *   are picked up by the once-a-minute background sync
 *   (services/backgroundJobs.js).
 * - Master Data / Company deletes schedule a company_totals recount (deletes
 *   leave no updated_at trail for the incremental sync).
 */
export function invalidateAfterWrites(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next()
  if (READ_ONLY_POST_RE.test(req.path)) return next()
  res.on('finish', () => {
    if (res.statusCode >= 400) return
    invalidate('count:')
    markStale('dashboard:')
    if (req.method === 'DELETE' && /^\/(master-data|companies)\b/.test(req.path)) requestFullTotalsRebuild()
    if (BULK_RE.test(req.path)) {
      if (/^\/master-data/.test(req.path)) invalidate('dashboard:') // new rows: show them now
      syncNow().catch(() => {})
    }
  })
  next()
}
