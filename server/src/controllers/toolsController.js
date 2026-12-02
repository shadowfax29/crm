import { asyncHandler } from '../middleware/errorHandler.js'
import { logActivity } from '../utils/activityLog.js'

/** GET /tools/tappedin-extension — Root-only, matches the Tools nav item's
 * gating (reuses the masterLog privilege, same pattern as Website Inquiries
 * and Newsletter Sign-ups). Returns the CDN download URL from config rather
 * than hardcoding it, so dropping in the real link (once the file is
 * uploaded to the CDN) only needs an env change + API restart, no frontend
 * rebuild. */
export const getTappedInExtension = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Tools is available to Root users only.' })
  const url = process.env.TAPPEDIN_EXTENSION_URL || null
  res.json({ url })
})

/** POST /tools/tappedin-extension/log-download — fired right as the user
 * clicks Download, so the Master Log (and this tool's own audit trail) can
 * show exactly who downloaded the extension and when. Logging the actual
 * download click here, not the page view above, since loading this page
 * doesn't mean someone downloaded anything. */
export const logTappedInExtensionDownload = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Tools is available to Root users only.' })
  await logActivity({
    module: 'Tools',
    recordId: 'tappedin-extension',
    recordLabel: 'TappedIn Extension',
    action: 'downloaded',
    detail: `${req.user.name} downloaded the TappedIn browser extension`,
    user: req.user,
  })
  res.json({ ok: true })
})
