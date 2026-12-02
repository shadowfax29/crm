// Guards the public, unauthenticated website-ingestion endpoints (see
// server/src/routes/index.js's /public/* routes and
// docs/Website-Form-CRM-Integration-Plan-v3.docx). There is no logged-in
// user on a public marketing-site form, so this can't use the normal JWT
// authRequired — instead, a shared secret the marketing site sends on every
// request.
//
// Honesty about what this actually buys: the key lives in the marketing
// site's own client-side JS (it has to, since the form posts directly from
// the visitor's browser), so it is not a true secret against someone who
// specifically targets this integration — only against generic bots
// scanning the internet for open endpoints. Combined with the honeypot
// field (checked in the controller) and the rate limiter below, that's
// adequate for a low-stakes public form; if abuse becomes a real problem,
// the next step up is a CAPTCHA on the form itself, not more here.
export function publicApiKeyRequired(req, res, next) {
  const configuredKey = process.env.WEBSITE_API_KEY
  if (!configuredKey) {
    console.warn('[public-api] WEBSITE_API_KEY is not set — public website-ingestion endpoints are disabled.')
    return res.status(503).json({ error: 'This endpoint is not configured yet.' })
  }
  const providedKey = req.headers['x-website-key']
  if (providedKey !== configuredKey) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  next()
}
