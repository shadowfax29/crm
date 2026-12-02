import { AsyncLocalStorage } from 'async_hooks'

/** Per-request context read by config/db.js `query()` (pool choice + query time cap). */
export const requestContext = new AsyncLocalStorage()

// Default cap for interactive reads. The browser gives up at 45s, so a read
// still running after this is wasted work that only slows everyone else down.
const DEFAULT_MAX_STATEMENT_SEC = Number(process.env.DB_MAX_STATEMENT_SEC || 25)

// Long-running by design: file uploads, exports, downloads, background runs.
const LONG_RUNNING_RE = /(export|bulk|upload|download|template|import|distribut|\/run\b)/i

export function requestContextMiddleware(req, _res, next) {
  const isAuth = req.path.startsWith('/auth/') || req.path === '/auth'
  const longRunning = LONG_RUNNING_RE.test(req.path)
  requestContext.run(
    {
      pool: isAuth ? 'auth' : 'main',
      maxStatementSec: longRunning ? 0 : DEFAULT_MAX_STATEMENT_SEC,
    },
    next
  )
}
