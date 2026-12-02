import { query } from '../config/db.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'
import { upsertCompany } from './bulkUploadService.js'
import { createLeadFromCompany } from '../controllers/masterController.js'
import { sendMail } from '../utils/mail.js'
import {
  newsletterThankYouEmail, websiteLeadWelcomeEmail, websiteLeadInternalNotificationEmail,
  publisherReferralThankYouEmail,
} from '../utils/emailTemplate.js'

// Internal "a new website lead just came in" notification goes here —
// a BD Ops distribution list, not an individual — so nobody has to keep
// refreshing the Website Leads list to notice a new submission. No real
// address exists yet; this placeholder must be replaced via the env var
// once the actual group mailbox is created.
const BD_OPS_NOTIFICATION_EMAIL = process.env.BD_OPS_NOTIFICATION_EMAIL || 'bd-ops@tapmind.com'
const APP_URL = (process.env.APP_URL || 'http://localhost:4001').replace(/\/$/, '')

// MySQL DATETIME ("2026-09-25 14:03:00") -> "25 Sep 2026", used in the
// facts row of the confirmation emails below — never routed through
// Date/UTC parsing, so it can't drift a day depending on server timezone.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function formatDateLabel(mysqlDateTime) {
  const m = String(mysqlDateTime || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  const [, yyyy, mm, dd] = m
  return `${dd} ${MONTHS[Number(mm) - 1]} ${yyyy}`
}

/** Website "Get Started" inquiry -> website_inquiries only (raw capture).
 * Used to also auto-create Company -> Contact -> Lead immediately — that's
 * been deliberately removed: a website lead is no longer assumed genuine
 * just because the form was submitted (spam, tire-kickers, wrong-fit
 * inquiries all used to pollute Company/Lead data the moment someone typed
 * anything in). Review and conversion is now a manual action (see
 * convertWebsiteInquiriesToLeads in masterController.js), triggered from a
 * checkbox on the Website Leads list by whoever has that privilege. */
export async function processWebsiteInquiry(payload, meta = {}) {
  const inquiryId = newId('WI')
  const firstName = String(payload.firstName || '').trim()
  const lastName = String(payload.lastName || '').trim()
  const email = String(payload.email || '').trim().toLowerCase()
  const companyName = String(payload.companyName || '').trim()
  const country = payload.country ? String(payload.country).trim() : null
  const mediationPlatform = payload.mediationPlatform ? String(payload.mediationPlatform).trim() : null
  const monthlyAdRequests = payload.monthlyAdRequests ? String(payload.monthlyAdRequests).trim() : null
  const integrationPath = payload.integrationPath ? String(payload.integrationPath).trim() : null
  const message = payload.message ? String(payload.message).trim() : null
  const hearAboutUs = payload.hearAboutUs ? String(payload.hearAboutUs).trim() : null
  const submittedDateLabel = formatDateLabel(new Date().toISOString().slice(0, 19).replace('T', ' '))

  await query(
    `INSERT INTO website_inquiries (
      id, first_name, last_name, email, company_name, country, mediation_platform,
      monthly_ad_requests, integration_path, message, hear_about_us, source, ip_address, status
    ) VALUES (
      :id, :firstName, :lastName, :email, :companyName, :country, :mediationPlatform,
      :monthlyAdRequests, :integrationPath, :message, :hearAboutUs, :source, :ipAddress, 'new'
    )`,
    {
      id: inquiryId, firstName, lastName, email, companyName, country, mediationPlatform,
      monthlyAdRequests, integrationPath, message, hearAboutUs,
      source: meta.source || null, ipAddress: meta.ipAddress || null,
    }
  )

  // Both fire-and-forget — a mail failure (or SMTP not configured, which
  // sendMail already handles gracefully) must never fail the inquiry
  // itself; the record above is already saved either way.
  sendMail({
    to: email,
    subject: `Thanks for reaching out, ${firstName}`,
    ...websiteLeadWelcomeEmail({ firstName, companyName, mediationPlatform, submittedDateLabel }),
  }).catch((err) => console.error('[website-leads] confirmation email failed:', err))

  sendMail({
    to: BD_OPS_NOTIFICATION_EMAIL,
    subject: `New Website Lead — ${companyName || email}`,
    ...websiteLeadInternalNotificationEmail({
      firstName, lastName, email, companyName, country, mediationPlatform,
      monthlyAdRequests, integrationPath, message, hearAboutUs, submittedDateLabel,
      reviewUrl: `${APP_URL}/website-inquiries`,
    }),
  }).catch((err) => console.error('[website-leads] internal notification email failed:', err))

  return { inquiryId }
}

/** Manual "Convert to Lead" — the checkbox action on the Website Leads list.
 * Does what processWebsiteInquiry used to do automatically: Company ->
 * Master Data row -> Contact (if not already known by email) -> Lead, all
 * attributed to the user who clicked Convert (not a synthetic "Website
 * Form" actor — a real person is choosing to act on this inquiry now).
 * Skips any inquiry already converted (status = 'converted') rather than
 * creating a second Company/Lead for it. Returns a per-row result list so
 * the caller can report exactly how many converted vs. were skipped. */
export async function convertWebsiteInquiriesToLeads(inquiryIds, user) {
  const placeholders = inquiryIds.map((_, i) => `:id${i}`).join(',')
  const params = Object.fromEntries(inquiryIds.map((id, i) => [`id${i}`, id]))
  const inquiries = await query(
    `SELECT * FROM website_inquiries WHERE id IN (${placeholders})`,
    params
  )

  const results = []
  for (const inquiry of inquiries) {
    if (inquiry.status === 'converted') {
      results.push({ id: inquiry.id, converted: false, reason: 'Already converted' })
      continue
    }
    try {
      const company = await upsertCompany(
        { seller_name: inquiry.company_name, publisher_country: inquiry.country },
        user
      )

      // Master Data didn't exist for website-originated companies before —
      // this is the one new piece of the conversion the old auto-pipeline
      // never did, so the company has at least one property row grounding
      // it in Master Data, same as every BA-uploaded company.
      const mdId = newId('TM-PRP')
      await query(
        `INSERT INTO master_data (
          id, company_id, seller_name, publisher_country, mediation, lead_assigned_by,
          created_by_id, created_by_name
        ) VALUES (
          :id, :companyId, :sellerName, :country, :mediation, :leadAssignedBy,
          :uid, :uname
        )`,
        {
          id: mdId, companyId: company.id, sellerName: inquiry.company_name,
          country: inquiry.country, mediation: inquiry.mediation_platform,
          leadAssignedBy: user.name, uid: user.id, uname: user.name,
        }
      )

      const existingContact = await query(
        'SELECT id FROM contacts WHERE LOWER(email) = :email LIMIT 1',
        { email: inquiry.email }
      )
      let contactId
      if (existingContact.length) {
        contactId = existingContact[0].id
      } else {
        contactId = newId('TM-CON')
        await query(
          `INSERT INTO contacts (
            id, company_id, first_name, last_name, designation, email, linkedin_id,
            contact_no, poc_country, country_code, social_link, contact_category, status,
            created_by_id, created_by_name
          ) VALUES (
            :id, :companyId, :firstName, :lastName, '', :email, '',
            '', :pocCountry, '', '', 'Generic', 'Active',
            :uid, :uname
          )`,
          {
            id: contactId, companyId: company.id, firstName: inquiry.first_name,
            lastName: inquiry.last_name || null, email: inquiry.email,
            pocCountry: inquiry.country || '',
            uid: user.id, uname: user.name,
          }
        )
        const contactFullName = `${inquiry.first_name} ${inquiry.last_name || ''}`.trim()
        await logActivity({
          module: 'Contact', recordId: contactId, recordLabel: contactFullName,
          action: 'created', detail: `${user.name} created contact "${contactFullName}" converting Website Lead ${inquiry.id}`, user,
        })
      }

      const companyRow = await query('SELECT * FROM companies WHERE id = :id LIMIT 1', { id: company.id })
      const { lead } = await createLeadFromCompany(companyRow[0], user, contactId, {
        currentMediationPlatform: inquiry.mediation_platform,
        monthlyAdRequests: inquiry.monthly_ad_requests,
        preferredIntegrationPath: inquiry.integration_path,
        comment: inquiry.message,
        leadSource: 'Website Form',
        channel: 'Inbound',
      })
      const leadId = lead?.id || null

      await query(
        `UPDATE website_inquiries SET status = 'converted', company_id = :companyId, contact_id = :contactId, lead_id = :leadId WHERE id = :id`,
        { id: inquiry.id, companyId: company.id, contactId, leadId }
      )
      await logActivity({
        module: 'WebsiteLead', recordId: inquiry.id, recordLabel: inquiry.company_name,
        action: 'converted',
        detail: `${user.name} converted Website Lead "${inquiry.company_name}" to Company ${company.id} / Lead ${leadId}`,
        user,
      })

      results.push({ id: inquiry.id, converted: true, companyId: company.id, contactId, leadId })
    } catch (err) {
      await query(
        `UPDATE website_inquiries SET status = 'error', error_message = :msg WHERE id = :id`,
        { id: inquiry.id, msg: String(err.message || err).slice(0, 255) }
      )
      results.push({ id: inquiry.id, converted: false, reason: err.message })
    }
  }

  const notFoundIds = inquiryIds.filter((id) => !inquiries.some((i) => i.id === id))
  for (const id of notFoundIds) results.push({ id, converted: false, reason: 'Not found' })

  return results
}

/** Newsletter sign-up ("Publisher Yield Notes" footer form) -> newsletter_subscribers.
 * Idempotent on (email, type) — a repeat sign-up for the SAME type just
 * flips status back to 'subscribed' rather than erroring or duplicating,
 * but the same email subscribing to the OTHER type gets its own row, since
 * they're two genuinely separate mailing lists. Links to an existing
 * Contact by email when one exists, but — per the plan's recommendation —
 * never creates a new Contact/Lead purely from a newsletter sign-up. */
export const NEWSLETTER_TYPES = ['Publisher Yield Notes', 'Newsletter']

export async function processNewsletterSignup(payload, meta = {}) {
  const email = String(payload.email || '').trim().toLowerCase()
  const name = payload.name ? String(payload.name).trim() : null
  const type = NEWSLETTER_TYPES.includes(payload.type) ? payload.type : 'Newsletter'

  const existing = await query(
    'SELECT id FROM newsletter_subscribers WHERE email = :email AND type = :type LIMIT 1',
    { email, type }
  )
  const matchedContact = await query('SELECT id FROM contacts WHERE LOWER(email) = :email LIMIT 1', { email })
  const contactId = matchedContact.length ? matchedContact[0].id : null

  if (existing.length) {
    await query(
      `UPDATE newsletter_subscribers SET status = 'subscribed', unsubscribed_at = NULL, contact_id = COALESCE(contact_id, :contactId) WHERE id = :id`,
      { id: existing[0].id, contactId }
    )
    return { id: existing[0].id, alreadySubscribed: true }
  }

  const id = newId('NL')
  await query(
    `INSERT INTO newsletter_subscribers (id, email, name, type, source, ip_address, status, contact_id)
     VALUES (:id, :email, :name, :type, :source, :ipAddress, 'subscribed', :contactId)`,
    { id, email, name, type, source: meta.source || null, ipAddress: meta.ipAddress || null, contactId }
  )

  // Fire-and-forget — a mail failure (or SMTP simply not being configured,
  // which sendMail already handles gracefully) must never fail the
  // subscription itself. Only on a genuinely NEW row, never on the
  // idempotent re-subscribe path above.
  sendMail({ to: email, subject: 'Thank you for Subscribing Us', ...newsletterThankYouEmail({ type }) })
    .catch((err) => console.error('[newsletter] thank-you email failed:', err))

  return { id, alreadySubscribed: false }
}

/** Unsubscribes every type the email is signed up for, unless a specific
 * `type` is given — an unsubscribe link that doesn't say which list it's
 * for should reasonably opt the person out of both. */
export async function processNewsletterUnsubscribe(email, type = null) {
  const cleaned = String(email || '').trim().toLowerCase()
  let where = 'WHERE email = :email'
  const params = { email: cleaned }
  if (type && NEWSLETTER_TYPES.includes(type)) {
    where += ' AND type = :type'
    params.type = type
  }
  const rows = await query(`SELECT id FROM newsletter_subscribers ${where}`, params)
  if (!rows.length) return { found: false }
  await query(
    `UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = NOW() WHERE email = :email ${type && NEWSLETTER_TYPES.includes(type) ? 'AND type = :type' : ''}`,
    params
  )
  return { found: true }
}

/** "Refer a Publisher" form -> publisher_referrals. Raw capture only, by
 * design — unlike processWebsiteInquiry above, this never creates a
 * Company/Contact/Lead; Admin reviews referrals and converts the promising
 * ones manually via the normal Lead-creation flow. */
export async function processPublisherReferral(payload, meta = {}) {
  const id = newId('PR')
  const referrerFirstName = String(payload.referrerFirstName || '').trim()
  const referrerLastName = String(payload.referrerLastName || '').trim()
  const referrerEmail = String(payload.referrerEmail || '').trim().toLowerCase()
  const message = payload.message ? String(payload.message).trim() : null
  const publisherName = String(payload.publisherName || '').trim()
  const publisherEmail = String(payload.publisherEmail || '').trim().toLowerCase()
  const websiteUrl = String(payload.websiteUrl || '').trim()
  const publisherType = String(payload.publisherType || '').trim()

  await query(
    `INSERT INTO publisher_referrals (
      id, referrer_first_name, referrer_last_name, referrer_email, message,
      publisher_name, publisher_email, website_url, publisher_type, source, ip_address, status
    ) VALUES (
      :id, :referrerFirstName, :referrerLastName, :referrerEmail, :message,
      :publisherName, :publisherEmail, :websiteUrl, :publisherType, :source, :ipAddress, 'received'
    )`,
    {
      id, referrerFirstName, referrerLastName, referrerEmail, message,
      publisherName, publisherEmail, websiteUrl, publisherType,
      source: meta.source || null, ipAddress: meta.ipAddress || null,
    }
  )

  // Fire-and-forget — same as the website-leads confirmation above.
  sendMail({
    to: referrerEmail,
    subject: `Referral received — ${publisherName}`,
    ...publisherReferralThankYouEmail({
      referrerFirstName, publisherName, publisherType,
      submittedDateLabel: formatDateLabel(new Date().toISOString().slice(0, 19).replace('T', ' ')),
    }),
  }).catch((err) => console.error('[publisher-referral] confirmation email failed:', err))

  return { id }
}
