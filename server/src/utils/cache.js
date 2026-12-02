/**
 * Small in-process cache for expensive, rarely-changing reads (filter
 * options, dashboard numbers, big-table row counts).
 *
 * - Single-flight: 50 users opening Master Data at once share ONE
 *   computation instead of starting 50.
 * - Stale-while-revalidate: once a value exists, an expired entry is still
 *   served instantly while a refresh runs in the background, so users never
 *   wait on a recompute after the first one.
 */
import { requestContext } from './requestContext.js'

const store = new Map()
const MAX_ENTRIES = 1000
// Background refreshes aren't tied to a waiting user, so they get a longer
// per-query cap than interactive requests (see requestContext.js).
const BACKGROUND_MAX_STATEMENT_SEC = 120

function setEntry(key, entry) {
  if (store.has(key)) store.delete(key)
  store.set(key, entry)
  if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value)
}

function refresh(key, ttlMs, staleMs, fn) {
  const existing = store.get(key)
  if (existing?.promise) return existing.promise
  const promise = Promise.resolve()
    .then(fn)
    .then((value) => {
      const now = Date.now()
      setEntry(key, { value, hasValue: true, builtAt: now, expires: now + ttlMs, staleUntil: now + ttlMs + staleMs })
      return value
    })
    .catch((err) => {
      const cur = store.get(key)
      if (cur?.hasValue) setEntry(key, { ...cur, promise: null })
      else store.delete(key)
      throw err
    })
  setEntry(key, { ...(existing || {}), promise })
  return promise
}

/**
 * @param {string} key
 * @param {number} ttlMs  how long a value is "fresh"
 * @param {() => Promise<any>} fn  computes the value
 * @param {{ staleMs?: number }} [opts]  how long past ttl a stale value may still be served
 */
export async function cached(key, ttlMs, fn, { staleMs = ttlMs * 6 } = {}) {
  const now = Date.now()
  const entry = store.get(key)
  if (entry?.hasValue) {
    if (now < entry.expires) return entry.value
    if (now < entry.staleUntil) {
      requestContext.run({ pool: 'main', maxStatementSec: BACKGROUND_MAX_STATEMENT_SEC }, () => {
        refresh(key, ttlMs, staleMs, fn).catch((err) => console.error('[cache] refresh failed', key, err.message))
      })
      return entry.value
    }
  }
  return refresh(key, ttlMs, staleMs, fn)
}

/** Drop entries outright — the next read recomputes (use for counts). */
export function invalidate(prefix) {
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key)
}

/**
 * Keep serving the old value but refresh it in the background on the next
 * read — at most once per `minAgeMs`, so a burst of edits can't trigger a
 * rebuild per edit.
 */
export function markStale(prefix, minAgeMs = 60 * 1000) {
  for (const [key, entry] of store) {
    if (key.startsWith(prefix) && entry.hasValue) {
      entry.expires = Math.min(entry.expires, (entry.builtAt || 0) + minAgeMs)
    }
  }
}

/** Runs async `fn` over `items` with at most `limit` running at once. */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return results
}
