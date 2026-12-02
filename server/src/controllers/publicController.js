import { asyncHandler } from '../middleware/errorHandler.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'
import { query } from '../config/db.js'
import { can } from '../middleware/auth.js'
import {
  processWebsiteInquiry, processNewsletterSignup, processNewsletterUnsubscribe, NEWSLETTER_TYPES,
  processPublisherReferral, convertWebsiteInquiriesToLeads,
} from '../services/websiteIngestService.js'
import { logActivity } from '../utils/activityLog.js'

// Shared by the single/bulk delete handlers below for all three raw-capture
// modules (Website Leads, Newsletter, Publisher Referral) — none of these
// tables have a foreign key pointing at them, so a delete is just removing
// the row itself, no cascade to worry about.
async function deleteByIds(table, ids) {
  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  await query(`DELETE t FROM ${table} t FORCE INDEX (PRIMARY) WHERE t.id IN (${placeholders})`, params)
}

function csvEscape(v) {
  const s = v == null ? '' : String(v)
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || null
}

/** POST /api/public/website-leads — the dev.tapmind.com "Get Started" form.
 * See docs/Website-Form-CRM-Integration-Plan-v3.docx Section 5. Gated by
 * publicApiKeyRequired + rateLimit (routes/index.js), not authRequired. */
export const submitWebsiteInquiry = asyncHandler(async (req, res) => {
  const b = req.body || {}

  // Honeypot — a field name real visitors never see or fill in (the
  // marketing site's form must render it visually hidden, not omit it, so a
  // bot that blindly fills every input trips it). Respond as if successful
  // so the bot gets no signal that it was caught.
  if (b.website || b.hp_field) {
    return res.json({ ok: true })
  }

  const firstName = String(b.firstName || '').trim()
  const lastName = String(b.lastName || '').trim()
  const email = String(b.email || '').trim()
  const companyName = String(b.companyName || '').trim()
  if (!firstName || !lastName || !email || !companyName) {
    return res.status(400).json({ error: 'First name, last name, work email, and company/app name are required.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }

  try {
    await processWebsiteInquiry(
      {
        firstName, lastName, email, companyName,
        country: b.country, mediationPlatform: b.mediationPlatform,
        monthlyAdRequests: b.monthlyAdRequests, integrationPath: b.integrationPath, message: b.message,
        hearAboutUs: b.hearAboutUs,
      },
      { source: b.source || null, ipAddress: clientIp(req) }
    )
  } catch (err) {
    // processWebsiteInquiry already recorded the raw row with status='error'
    // before rethrowing — nothing lost. A public, unauthenticated caller
    // never sees the real error (could be a raw SQL message), only this.
    console.error('[public] website inquiry processing failed:', err)
    return res.status(500).json({ error: 'Could not process your submission. Please try again.' })
  }

  res.json({ ok: true })
})

/** POST /api/public/newsletter-subscribe — the "Publisher Yield Notes" footer form. */
export const subscribeNewsletter = asyncHandler(async (req, res) => {
  const b = req.body || {}
  if (b.website || b.hp_field) {
    return res.json({ ok: true })
  }

  const email = String(b.email || '').trim()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }

  try {
    await processNewsletterSignup(
      { email, name: b.name, type: b.type },
      { source: b.source || null, ipAddress: clientIp(req) }
    )
  } catch (err) {
    console.error('[public] newsletter signup failed:', err)
    return res.status(500).json({ error: 'Could not process your subscription. Please try again.' })
  }

  res.json({ ok: true })
})

/** POST /api/public/newsletter-unsubscribe — for an unsubscribe link/page on the site.
 * `type` is optional — omit it to unsubscribe from both lists at once. */
export const unsubscribeNewsletter = asyncHandler(async (req, res) => {
  const b = req.body || {}
  const email = String(b.email || '').trim()
  if (!email) return res.status(400).json({ error: 'Email is required.' })
  await processNewsletterUnsubscribe(email, b.type)
  // Always ok:true, even if the email wasn't found — an unsubscribe page
  // shouldn't leak whether a given address was ever subscribed.
  res.json({ ok: true })
})

/** POST /api/public/publisher-referral — the "Refer a Publisher" form.
 * Raw capture only (see processPublisherReferral) — never creates a
 * Company/Contact/Lead automatically. */
export const submitPublisherReferral = asyncHandler(async (req, res) => {
  const b = req.body || {}
  if (b.website || b.hp_field) {
    return res.json({ ok: true })
  }

  const referrerFirstName = String(b.referrerFirstName || '').trim()
  const referrerLastName = String(b.referrerLastName || '').trim()
  const referrerEmail = String(b.referrerEmail || '').trim()
  const publisherName = String(b.publisherName || '').trim()
  const publisherEmail = String(b.publisherEmail || '').trim()
  const websiteUrl = String(b.websiteUrl || '').trim()
  const publisherType = String(b.publisherType || '').trim()
  if (!referrerFirstName || !referrerLastName || !referrerEmail || !publisherName || !publisherEmail || !websiteUrl || !publisherType) {
    return res.status(400).json({ error: 'Your name, your email, publisher name, publisher email, website/app URL, and publisher type are required.' })
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailPattern.test(referrerEmail) || !emailPattern.test(publisherEmail)) {
    return res.status(400).json({ error: 'Enter valid email addresses.' })
  }

  try {
    await processPublisherReferral(
      { referrerFirstName, referrerLastName, referrerEmail, message: b.message, publisherName, publisherEmail, websiteUrl, publisherType },
      { source: b.source || null, ipAddress: clientIp(req) }
    )
  } catch (err) {
    console.error('[public] publisher referral processing failed:', err)
    return res.status(500).json({ error: 'Could not process your referral. Please try again.' })
  }

  res.json({ ok: true })
})

// Shared by both the paginated list and the CSV export below, so a filtered
// export always matches exactly what's on screen.
function buildWebsiteInquiryWhere(queryParams) {
  const { q, status, from, to } = queryParams
  let where = ' WHERE 1=1'
  const params = {}
  if (status) { where += ' AND status = :status'; params.status = status }
  if (from) { where += ' AND created_at >= :from'; params.from = from }
  if (to) { where += ' AND created_at <= :to'; params.to = `${to} 23:59:59` }
  if (q) {
    where += ` AND (first_name LIKE :q OR last_name LIKE :q OR email LIKE :q OR company_name LIKE :q)`
    params.q = `%${q}%`
  }
  return { where, params }
}

/** GET /api/website-inquiries — Root-only admin view of raw submissions
 * (processed, spam-blocked, or errored), per the plan's Section 8. Date
 * Range filters on created_at (the "Submitted" date shown in the UI). */
export const listWebsiteInquiries = asyncHandler(async (req, res) => {
  if (!can(req.user, 'websiteLeads', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to view Website Leads.' })
  }

  const { page, pageSize, offset } = parsePagination(req.query, 20)
  const { where, params } = buildWebsiteInquiryWhere(req.query)

  const countRows = await query(`SELECT COUNT(*) AS total FROM website_inquiries ${where}`, params)
  const total = countRows[0]?.total || 0
  const rows = await query(
    `SELECT * FROM website_inquiries ${where} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  res.json({ data: rows, ...paginationMeta(total, page, pageSize) })
})

/** GET /api/website-inquiries/export — CSV of whatever the current filters
 * (status/date range/search) match. Root-only, same filter builder as the
 * list above so the export always matches what's on screen. */
export const exportWebsiteInquiries = asyncHandler(async (req, res) => {
  if (!can(req.user, 'websiteLeads', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to export Website Leads.' })
  }

  const { where, params } = buildWebsiteInquiryWhere(req.query)
  const rows = await query(
    `SELECT created_at, first_name, last_name, email, company_name, country, mediation_platform,
      monthly_ad_requests, integration_path, message, hear_about_us, source, status, error_message, lead_id
     FROM website_inquiries ${where} ORDER BY created_at DESC`,
    params
  )

  const columns = [
    'Submitted Date', 'First Name', 'Last Name', 'Email', 'Company / App', 'Country',
    'Current Mediation', 'Monthly Ad Requests', 'Integration Path', 'Message', 'Where Heard About Us', 'Source', 'Status', 'Error', 'Lead ID',
  ]
  const lines = [columns.map(csvEscape).join(',')]
  for (const r of rows) {
    lines.push([
      r.created_at, r.first_name, r.last_name, r.email, r.company_name, r.country,
      r.mediation_platform, r.monthly_ad_requests, r.integration_path, r.message, r.hear_about_us, r.source, r.status, r.error_message, r.lead_id,
    ].map(csvEscape).join(','))
  }

  const fileName = `tapmind-website-inquiries-${Date.now()}.csv`
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  res.send(lines.join('\n'))
})

// Shared by both the paginated list and the CSV export below, so a filtered
// export always matches exactly what's on screen.
function buildNewsletterWhere(queryParams) {
  const { q, status, type, from, to } = queryParams
  let where = ' WHERE 1=1'
  const params = {}
  if (status) { where += ' AND status = :status'; params.status = status }
  if (type) { where += ' AND type = :type'; params.type = type }
  if (from) { where += ' AND subscribed_at >= :from'; params.from = from }
  if (to) { where += ' AND subscribed_at <= :to'; params.to = `${to} 23:59:59` }
  if (q) {
    where += ` AND (email LIKE :q OR name LIKE :q)`
    params.q = `%${q}%`
  }
  return { where, params }
}

/** GET /api/newsletter-subscribers — Root-only admin view. Date Range
 * filters on subscribed_at (the "Submitted" date shown in the UI). */
export const listNewsletterSubscribers = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Newsletter is available to Root users only.' })

  const { page, pageSize, offset } = parsePagination(req.query, 20)
  const { where, params } = buildNewsletterWhere(req.query)

  const countRows = await query(`SELECT COUNT(*) AS total FROM newsletter_subscribers ${where}`, params)
  const total = countRows[0]?.total || 0
  const rows = await query(
    `SELECT * FROM newsletter_subscribers ${where} ORDER BY subscribed_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  res.json({ data: rows, facets: { types: NEWSLETTER_TYPES }, ...paginationMeta(total, page, pageSize) })
})

/** GET /api/newsletter-subscribers/export — CSV of whatever the current
 * filters (status/type/date range/search) match. Root-only, same filter
 * builder as the list above so the export always matches what's on screen. */
export const exportNewsletterSubscribers = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Newsletter is available to Root users only.' })

  const { where, params } = buildNewsletterWhere(req.query)
  const rows = await query(
    `SELECT email, name, type, status, source, subscribed_at, unsubscribed_at FROM newsletter_subscribers ${where} ORDER BY subscribed_at DESC`,
    params
  )

  const columns = ['Submitted Date', 'Email', 'Name', 'Type', 'Status', 'Source', 'Unsubscribed Date']
  const lines = [columns.map(csvEscape).join(',')]
  for (const r of rows) {
    lines.push([r.subscribed_at, r.email, r.name, r.type, r.status, r.source, r.unsubscribed_at].map(csvEscape).join(','))
  }

  const fileName = `tapmind-newsletter-subscribers-${Date.now()}.csv`
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  res.send(lines.join('\n'))
})

// Shared by both the paginated list and the CSV export below, so a filtered
// export always matches exactly what's on screen.
function buildPublisherReferralWhere(queryParams) {
  const { q, publisherType, from, to } = queryParams
  let where = ' WHERE 1=1'
  const params = {}
  if (publisherType) { where += ' AND publisher_type = :publisherType'; params.publisherType = publisherType }
  if (from) { where += ' AND created_at >= :from'; params.from = from }
  if (to) { where += ' AND created_at <= :to'; params.to = `${to} 23:59:59` }
  if (q) {
    where += ` AND (
      referrer_first_name LIKE :q OR referrer_last_name LIKE :q OR referrer_email LIKE :q
      OR publisher_name LIKE :q OR publisher_email LIKE :q
    )`
    params.q = `%${q}%`
  }
  return { where, params }
}

/** GET /api/publisher-referrals — Root-only admin view of "Refer a
 * Publisher" submissions. Date Range filters on created_at. */
export const listPublisherReferrals = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Publisher Referral is available to Root users only.' })

  const { page, pageSize, offset } = parsePagination(req.query, 20)
  const { where, params } = buildPublisherReferralWhere(req.query)

  const countRows = await query(`SELECT COUNT(*) AS total FROM publisher_referrals ${where}`, params)
  const total = countRows[0]?.total || 0
  const rows = await query(
    `SELECT * FROM publisher_referrals ${where} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  res.json({ data: rows, ...paginationMeta(total, page, pageSize) })
})

/** GET /api/publisher-referrals/export — CSV of whatever the current
 * filters (search/publisher type/date range) match. Root-only, same filter
 * builder as the list above so the export always matches what's on screen. */
export const exportPublisherReferrals = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Publisher Referral is available to Root users only.' })

  const { where, params } = buildPublisherReferralWhere(req.query)
  const rows = await query(
    `SELECT created_at, referrer_first_name, referrer_last_name, referrer_email, message,
      publisher_name, publisher_email, website_url, publisher_type, source, status
     FROM publisher_referrals ${where} ORDER BY created_at DESC`,
    params
  )

  const columns = [
    'Submitted Date', 'Referrer First Name', 'Referrer Last Name', 'Referrer Email', 'Message',
    'Publisher Name', 'Publisher Email', 'Website / App URL', 'Publisher Type', 'Source', 'Status',
  ]
  const lines = [columns.map(csvEscape).join(',')]
  for (const r of rows) {
    lines.push([
      r.created_at, r.referrer_first_name, r.referrer_last_name, r.referrer_email, r.message,
      r.publisher_name, r.publisher_email, r.website_url, r.publisher_type, r.source, r.status,
    ].map(csvEscape).join(','))
  }

  const fileName = `tapmind-publisher-referrals-${Date.now()}.csv`
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  res.send(lines.join('\n'))
})

/** DELETE /website-inquiries — bulk, Root-only. Body: { ids: [...] }.
 * Raw-capture log rows only — deleting one never touches the Company/
 * Contact/Lead it may have created (lead_id etc. are just a pointer here,
 * not a real relationship anything else depends on). */
export const deleteWebsiteInquiries = asyncHandler(async (req, res) => {
  if (!can(req.user, 'websiteLeads', 'delete') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to delete Website Leads.' })
  }
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : []
  if (!ids.length) return res.status(400).json({ error: 'Select at least one row to delete.' })

  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  const rows = await query(`SELECT id, first_name, last_name, company_name FROM website_inquiries WHERE id IN (${placeholders})`, params)
  if (!rows.length) return res.status(404).json({ error: 'None of the selected rows were found.' })

  await deleteByIds('website_inquiries', rows.map((r) => r.id))
  await logActivity({
    module: 'WebsiteLead', recordId: rows[0].id, recordLabel: `${rows.length} row(s)`, action: 'deleted',
    detail: `${req.user.name} deleted ${rows.length} Website Lead submission(s)`, user: req.user,
  })
  res.json({ message: `Deleted ${rows.length} Website Lead row${rows.length === 1 ? '' : 's'}.` })
})

/** POST /website-inquiries/convert — bulk "Convert to Lead" checkbox action.
 * Body: { ids: [...] }. Gated by websiteLeads' own `create` privilege (same
 * action-shape as every other module's "this creates new records" gate) —
 * gives Root access today, same as the rest of the module, but switchable
 * to another team later via Access Management without a code change. */
export const convertWebsiteLeads = asyncHandler(async (req, res) => {
  if (!can(req.user, 'websiteLeads', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'No privilege to convert Website Leads.' })
  }
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : []
  if (!ids.length) return res.status(400).json({ error: 'Select at least one row to convert.' })

  const results = await convertWebsiteInquiriesToLeads(ids, req.user)
  const converted = results.filter((r) => r.converted)
  const skipped = results.filter((r) => !r.converted)

  res.json({
    message: `Converted ${converted.length} Website Lead${converted.length === 1 ? '' : 's'} to Lead.`
      + (skipped.length ? ` Skipped ${skipped.length} (${skipped.map((s) => s.reason).join(', ')}).` : ''),
    results,
  })
})

/** DELETE /newsletter-subscribers — bulk, Root-only. Body: { ids: [...] }. */
export const deleteNewsletterSubscribers = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Newsletter is available to Root users only.' })
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : []
  if (!ids.length) return res.status(400).json({ error: 'Select at least one row to delete.' })

  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  const rows = await query(`SELECT id, email FROM newsletter_subscribers WHERE id IN (${placeholders})`, params)
  if (!rows.length) return res.status(404).json({ error: 'None of the selected rows were found.' })

  await deleteByIds('newsletter_subscribers', rows.map((r) => r.id))
  await logActivity({
    module: 'Newsletter', recordId: rows[0].id, recordLabel: `${rows.length} row(s)`, action: 'deleted',
    detail: `${req.user.name} deleted ${rows.length} Newsletter signup(s)`, user: req.user,
  })
  res.json({ message: `Deleted ${rows.length} Newsletter signup${rows.length === 1 ? '' : 's'}.` })
})

/** DELETE /publisher-referrals — bulk, Root-only. Body: { ids: [...] }. */
export const deletePublisherReferrals = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) return res.status(403).json({ error: 'Publisher Referral is available to Root users only.' })
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : []
  if (!ids.length) return res.status(400).json({ error: 'Select at least one row to delete.' })

  const placeholders = ids.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  const rows = await query(`SELECT id, publisher_name FROM publisher_referrals WHERE id IN (${placeholders})`, params)
  if (!rows.length) return res.status(404).json({ error: 'None of the selected rows were found.' })

  await deleteByIds('publisher_referrals', rows.map((r) => r.id))
  await logActivity({
    module: 'PublisherReferral', recordId: rows[0].id, recordLabel: `${rows.length} row(s)`, action: 'deleted',
    detail: `${req.user.name} deleted ${rows.length} Publisher Referral(s)`, user: req.user,
  })
  res.json({ message: `Deleted ${rows.length} Publisher Referral${rows.length === 1 ? '' : 's'}.` })
})
