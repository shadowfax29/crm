// Lightweight in-memory per-IP rate limiter — no Redis/external store, since
// this is only guarding two low-traffic public form endpoints (website
// inquiry + newsletter signup), not the whole API. State resets on process
// restart, which is fine for its purpose (blunting a scripted spam burst,
// not a durable ban list).
//
// Requires app.set('trust proxy', ...) in server/src/index.js to see the
// real visitor IP rather than nginx's — already set there.
const buckets = new Map()

// Sweeps old buckets periodically so this can't grow unbounded under
// sustained traffic from many distinct IPs.
const SWEEP_INTERVAL_MS = 10 * 60 * 1000
setInterval(() => {
  const now = Date.now()
  for (const [ip, timestamps] of buckets) {
    const recent = timestamps.filter((t) => now - t < SWEEP_INTERVAL_MS)
    if (recent.length) buckets.set(ip, recent)
    else buckets.delete(ip)
  }
}, SWEEP_INTERVAL_MS).unref()

export function rateLimit({ windowMs = 60_000, max = 10 } = {}) {
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown'
    const now = Date.now()
    const bucket = buckets.get(ip) || []
    const recent = bucket.filter((t) => now - t < windowMs)
    if (recent.length >= max) {
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' })
    }
    recent.push(now)
    buckets.set(ip, recent)
    next()
  }
}
