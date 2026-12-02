// Lightweight in-memory per-IP rate limiter — no Redis/external store.
// Used for the public website forms (inquiry + newsletter) and the public
// sign-in endpoints. State resets on process restart, which is fine for its
// purpose (blunting scripted bursts, not a durable ban list).
//
// Requires app.set('trust proxy', ...) in server/src/index.js to see the
// real visitor IP rather than nginx's — already set there.

const SWEEP_INTERVAL_MS = 10 * 60 * 1000

/**
 * @param windowMs      sliding window length
 * @param max           requests (or failures) allowed per IP per window
 * @param failuresOnly  count only responses with status >= 400 — for sign-in,
 *                      so a whole office signing in from one IP is never
 *                      blocked, while password guessing / spraying is.
 * @param message       error text for the 429
 */
export function rateLimit({ windowMs = 60_000, max = 10, failuresOnly = false, message } = {}) {
  // Each limiter keeps its own counts, so the sign-in limit and the website
  // form limit never add up against each other.
  const buckets = new Map()
  setInterval(() => {
    const now = Date.now()
    for (const [ip, timestamps] of buckets) {
      const recent = timestamps.filter((t) => now - t < Math.max(windowMs, SWEEP_INTERVAL_MS))
      if (recent.length) buckets.set(ip, recent)
      else buckets.delete(ip)
    }
  }, SWEEP_INTERVAL_MS).unref()

  const record = (ip) => {
    const list = buckets.get(ip) || []
    list.push(Date.now())
    buckets.set(ip, list)
  }

  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown'
    const now = Date.now()
    const recent = (buckets.get(ip) || []).filter((t) => now - t < windowMs)
    buckets.set(ip, recent)
    if (recent.length >= max) {
      const retryAfter = Math.ceil((recent[0] + windowMs - now) / 1000)
      res.set('Retry-After', String(Math.max(retryAfter, 1)))
      return res.status(429).json({ error: message || 'Too many requests. Please try again shortly.' })
    }
    if (failuresOnly) {
      res.on('finish', () => { if (res.statusCode >= 400) record(ip) })
    } else {
      record(ip)
    }
    next()
  }
}
