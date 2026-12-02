export function errorHandler(err, _req, res, _next) {
  console.error('[api]', err)
  // A streaming response (e.g. the large Company/Master Data CSV exports)
  // may already have flushed headers + partial data before this fires —
  // res.status()/res.json() would throw ERR_HTTP_HEADERS_SENT on top of the
  // original error. Nothing to do but end the connection at that point; the
  // client sees a truncated download rather than a crashed process.
  if (res.headersSent) {
    res.end()
    return
  }
  // MariaDB max_statement_time exceeded (see config/db.js) — a read was
  // stopped because it ran too long. Tell the user to narrow it down instead
  // of leaving the request hanging until the browser times out.
  if (err.errno === 1969) {
    return res.status(503).json({
      error: 'This request took too long and was stopped. Please narrow your filters/search and try again.',
    })
  }
  const status = err.status || 500
  res.status(status).json({
    error: err.message || 'Internal server error',
    details: err.details || undefined,
  })
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
}
