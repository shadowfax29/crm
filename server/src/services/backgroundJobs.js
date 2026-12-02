import { requestContext } from '../utils/requestContext.js'
import { ensureSchemaFeatures, refreshSchemaFeatures } from '../utils/schemaFeatures.js'
import { markStale } from '../utils/cache.js'
import { syncFacets, rebuildFacets, facetStoreReady } from './facetStore.js'
import {
  syncCompanyTotals, rebuildCompanyTotals, companyTotalsReady, takeFullTotalsRebuildRequest,
} from './companyTotals.js'

const SYNC_EVERY_MS = 60 * 1000
const NIGHTLY_HOUR_IST = 3 // 03:00 IST — full rebuilds (drops values of deleted rows)

let lastNightlyDate = null
let ticking = false

function istNow() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000) // UTC fields of this = IST wall clock
}

async function tick() {
  if (ticking) return
  ticking = true
  try {
    await ensureSchemaFeatures()
    const ist = istNow()
    const today = ist.toISOString().slice(0, 10)
    if (ist.getUTCHours() === NIGHTLY_HOUR_IST && lastNightlyDate !== today) {
      lastNightlyDate = today
      const t = Date.now()
      if (facetStoreReady()) await rebuildFacets()
      if (companyTotalsReady()) await rebuildCompanyTotals()
      markStale('facets:', 0)
      console.log(`[jobs] nightly facet + company totals rebuild done in ${Date.now() - t}ms`)
      return
    }
    if (companyTotalsReady() && takeFullTotalsRebuildRequest()) await rebuildCompanyTotals()
    const added = facetStoreReady() ? await syncFacets() : 0
    if (companyTotalsReady()) await syncCompanyTotals()
    if (added) markStale('facets:', 0) // new filter values → cached lists refresh on next read
  } catch (err) {
    console.error('[jobs] background sync failed:', err.message)
  } finally {
    ticking = false
  }
}

/** Runs one sync right away (e.g. right after an upload) instead of waiting for the next tick. */
export function syncNow() {
  return requestContext.run({ pool: 'main', maxStatementSec: 0 }, () => tick())
}

export function startBackgroundJobs() {
  // No per-query time cap for jobs: they aren't holding up a user.
  requestContext.run({ pool: 'main', maxStatementSec: 0 }, () => {
    refreshSchemaFeatures().catch(() => {})
    setInterval(() => { tick() }, SYNC_EVERY_MS)
  })
}
