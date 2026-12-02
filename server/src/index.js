import express from 'express'
import cors from 'cors'
import morgan from 'morgan'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import { webcrypto } from 'crypto'
import router from './routes/index.js'
import { errorHandler } from './middleware/errorHandler.js'
import { requestContextMiddleware } from './utils/requestContext.js'
import { invalidateAfterWrites } from './middleware/cacheInvalidation.js'
import { warmCaches } from './utils/warmCaches.js'
import { startBackgroundJobs } from './services/backgroundJobs.js'

// globalThis.crypto (with .getRandomValues) is only exposed automatically by
// Node 20+. Older Node LTS versions (still common on existing production
// boxes) don't have it, which breaks otplib's TOTP secret generation with
// "crypto.getRandomValues must be defined" — polyfill it from Node's own
// built-in webcrypto implementation (available since Node 15) so this works
// regardless of which Node version is actually running.
if (!globalThis.crypto) globalThis.crypto = webcrypto

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../.env') })

const app = express()
const port = Number(process.env.PORT || 4000)

// Behind nginx in production (see CLAUDE.md) — without this, req.ip always
// resolves to nginx's own address, not the real visitor's, which breaks
// per-IP rate limiting on the public website-ingestion endpoints (see
// middleware/rateLimiter.js) and the ip_address column those endpoints log.
app.set('trust proxy', 1)

app.use(cors({
  // Dev: allow localhost, LAN, and Cursor forwarded origins
  origin: (origin, cb) => {
    if (!origin) return cb(null, true)
    const allowed = process.env.CORS_ORIGIN
    if (!allowed || allowed === '*') return cb(null, true)
    const list = allowed.split(',').map((s) => s.trim()).filter(Boolean)
    if (list.includes(origin) || list.includes('*')) return cb(null, true)
    // Allow any localhost / 127.0.0.1 / private LAN during development
    if (process.env.NODE_ENV !== 'production') {
      if (
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
        || /^https?:\/\/192\.168\.\d+\.\d+(:\d+)?$/i.test(origin)
        || /^https?:\/\/10\.\d+\.\d+\.\d+(:\d+)?$/i.test(origin)
        || /\.cursor\.sh$/i.test(origin)
        || /\.githubpreview\.dev$/i.test(origin)
      ) {
        return cb(null, true)
      }
    }
    return cb(null, list[0] || false)
  },
  credentials: true,
}))
// 2mb was fine for ordinary request bodies, but a checkbox-driven "export
// selected" request (a JSON array of company IDs) or other bulk-selection
// payloads can legitimately grow large at real scale (tens of thousands of
// rows) — headroom raised accordingly. File uploads (Master Data/Company
// bulk create) go through multer/multipart, not this JSON body parser, so
// their own limits (set where each upload route is defined) are separate.
app.use(express.json({ limit: '15mb' }))
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'))

app.use('/api', requestContextMiddleware, invalidateAfterWrites, router)

app.use(errorHandler)

const server = app.listen(port, () => {
  console.log(`TapMind CRM API (Phase 2) listening on http://localhost:${port}`)
  console.log(`Health: GET /api/health`)
  // Pre-build filter-option caches shortly after start (background, one at a time).
  setTimeout(() => { warmCaches() }, 10 * 1000)
  // Facet + company-totals sync every minute, full rebuild nightly (03:00 IST).
  startBackgroundJobs()
})

// Large batch operations (a 150k-200k row Master Data upload, or a Company
// export of similar size) can legitimately run for minutes — Node's own
// built-in request/header timeouts (5 min / 60s by default on modern Node)
// would otherwise abort the connection mid-operation regardless of how the
// route handler itself is written. Disabled at the Node HTTP server level.
// IMPORTANT: if this API sits behind nginx (it does in production — see
// CLAUDE.md), nginx has its OWN default proxy_read_timeout (60s) that will
// still cut the connection even with these disabled here — that has to be
// raised separately in the nginx site config (proxy_read_timeout /
// proxy_send_timeout for this API's location block); Node can't override it.
server.requestTimeout = 0
server.headersTimeout = 0
server.timeout = 0
