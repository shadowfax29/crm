import { cached } from './cache.js'
import { buildMasterDataFacets, buildCompanyFacets } from '../controllers/masterController.js'
import { loadStrategyFacets } from '../controllers/strategyController.js'
import { buildMasterLogFacets } from '../controllers/masterLogController.js'

const TTL = 10 * 60 * 1000
const STALE = 24 * 60 * 60 * 1000

// Same keys/options as the controllers use, so the first real request after a
// restart gets an instant answer instead of waiting ~10-25s for a cold build.
const WARMERS = [
  ['facets:master-data', buildMasterDataFacets],
  ['facets:companies', buildCompanyFacets],
  ['facets:strategies', loadStrategyFacets],
  ['facets:master-log', buildMasterLogFacets],
]

/** Builds the expensive filter-option lists one at a time in the background. */
export async function warmCaches() {
  for (const [key, fn] of WARMERS) {
    const t = Date.now()
    try {
      await cached(key, TTL, fn, { staleMs: STALE })
      console.log(`[cache] warmed ${key} in ${Date.now() - t}ms`)
    } catch (err) {
      console.error(`[cache] warm ${key} failed:`, err.message)
    }
  }
}
