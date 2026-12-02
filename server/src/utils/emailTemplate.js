// Matches the login page's black/orange, Archivo + Space Mono treatment
// (src/pages/Login.jsx) — every transactional email shares that same look,
// not the generic light "SaaS notification" style. Font-family stacks lead
// with the real fonts (loaded best-effort via the @import below, since a
// handful of clients — Apple Mail, some webmail — honor it) but always fall
// back to a bold system sans / monospace so the email still reads correctly
// in clients that strip <style>/@import entirely (Gmail, Outlook).
const ORANGE = '#FF6A1F'
const BG = '#000000'
const PANEL_BG = '#0B0B0B'
const FIELD_BG = '#141414'
const BORDER = 'rgba(255,255,255,.14)'
const TEXT = '#F5F5F5'
const MUTED = '#8A8A8A'
const DIM = '#6A6A6A'
const FONT_HEAD = "'Archivo', Arial, Helvetica, sans-serif"
const FONT_MONO = "'Space Mono', 'Courier New', Courier, monospace"

// The actual TapMind wordmark (white-on-transparent, made for a dark
// background — same asset the login page uses) rather than a hardcoded
// "TapMind" text label. Served from `public/` (Vite copies it to the built
// dist/ root unhashed), so the URL stays stable across rebuilds — a locally
// imported asset in src/assets isn't reachable from an email client, since
// Vite hashes those filenames per build.
const APP_URL = (process.env.APP_URL || 'http://localhost:4001').replace(/\/$/, '')
const LOGO_URL = `${APP_URL}/tapmind-logo-email.png`

/**
 * Shared branded wrapper for every TapMind CRM email. Table-based layout with
 * inline styles for broad client compatibility (Outlook, Gmail, etc.) — no
 * external image dependency, since a locally-hosted logo isn't reliably
 * reachable from an email client.
 */
export function renderEmail({ heading, lines = [], facts = [], cta, note }) {
  const paragraphs = lines
    .map((line) => `<p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:${TEXT};font-family:${FONT_HEAD};">${line}</p>`)
    .join('')

  // A "card" of label/value pairs — one row per fact, not side-by-side
  // columns like renderSiteEmail's — reads better for a longer field list
  // (an internal lead-notification email can have 8+ fields) than a cramped
  // multi-column strip would.
  const factsBlock = facts.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;border:1px solid ${BORDER};background:${FIELD_BG};">
        ${facts.map((f, i) => `
          <tr>
            <td style="padding:10px 14px;${i < facts.length - 1 ? `border-bottom:1px solid ${BORDER};` : ''}width:38%;vertical-align:top;">
              <p style="margin:0;font-size:9.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${MUTED};font-family:${FONT_MONO};">${f.k}</p>
            </td>
            <td style="padding:10px 14px;${i < facts.length - 1 ? `border-bottom:1px solid ${BORDER};` : ''}vertical-align:top;">
              <p style="margin:0;font-size:13px;color:${TEXT};font-family:${FONT_HEAD};">${f.v}</p>
            </td>
          </tr>`).join('')}
      </table>`
    : ''

  const ctaBlock = cta
    ? `<tr><td style="padding:10px 0 4px;">
        <a href="${cta.url}" style="display:inline-block;background:${ORANGE};color:#0A0A0A;text-decoration:none;font-weight:800;font-size:13px;letter-spacing:1.4px;text-transform:uppercase;padding:15px 30px;font-family:${FONT_HEAD};border:1px solid ${ORANGE};">${cta.label}</a>
      </td></tr>`
    : ''

  const noteBlock = note
    ? `<p style="margin:22px 0 0;font-size:12px;line-height:1.6;color:${DIM};font-family:${FONT_HEAD};">${note}</p>`
    : ''

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Archivo:wght@700;800;900&family=Space+Mono:wght@400;700&display=swap');
    </style>
  </head>
  <body style="margin:0;padding:0;background:${BG};font-family:${FONT_HEAD};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${PANEL_BG};border:1px solid ${BORDER};">
            <tr>
              <td style="padding:24px 28px;border-bottom:1px solid ${BORDER};">
                <img src="${LOGO_URL}" alt="TapMind" height="26" style="display:block;height:26px;width:auto;border:0;" />
              </td>
            </tr>
            <tr>
              <td style="padding:32px 28px;">
                <h1 style="margin:0 0 18px;font-size:22px;font-weight:900;letter-spacing:-.02em;text-transform:uppercase;color:#ffffff;font-family:${FONT_HEAD};">${heading}</h1>
                ${paragraphs}
                ${factsBlock}
                <table role="presentation" cellpadding="0" cellspacing="0">${ctaBlock}</table>
                ${noteBlock}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;border-top:1px solid ${BORDER};">
                <p style="margin:0;font-size:10.5px;letter-spacing:.05em;color:${DIM};font-family:${FONT_MONO};">© ${new Date().getFullYear()} TAPMIND — AUTOMATED MESSAGE, PLEASE DON'T REPLY DIRECTLY.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

function textFromLines(heading, lines, cta, note, facts = []) {
  const parts = [heading, '', ...lines.map((l) => l.replace(/<[^>]+>/g, ''))]
  if (facts.length) parts.push('', ...facts.map((f) => `${f.k}: ${f.v}`))
  if (cta) parts.push('', `${cta.label}: ${cta.url}`)
  if (note) parts.push('', note.replace(/<[^>]+>/g, ''))
  parts.push('', '— TapMind CRM')
  return parts.join('\n')
}

// ---------------------------------------------------------------------------
// Marketing-site-styled emails — light (white/black/orange), matching
// tapmind.com itself, NOT the dark CRM-login look renderEmail() above uses.
// These three go to people who filled out a public form on the marketing
// site (Get Started, Newsletter, Refer a Publisher) — approved design
// ("Format A" of the concepts reviewed) — so they read like the site, not
// like an internal CRM notification.
const SITE_ORANGE = '#ff5a1f'
const SITE_INK = '#15130f'
const SITE_MUTED = '#6b6660'
const SITE_BORDER = '#eee9e1'
const SITE_LOGO_URL = 'https://assts.tmadsrv.com/logos/Tapmind-Logo-dark.png'
const SITE_FONT_HEAD = "'Archivo', Arial, Helvetica, sans-serif"
const SITE_FONT_BODY = "'Inter', Arial, Helvetica, sans-serif"

function renderSiteEmail({ eyebrow, headingLines, lines = [], facts = [], cta, footerNote }) {
  const headingHtml = headingLines
    .map((l, i) => `${i > 0 ? '<br/>' : ''}${l.accent ? `<span style="color:${SITE_ORANGE};">${l.text}</span>` : l.text}`)
    .join('')

  const paragraphs = lines
    .map((line) => `<p style="margin:0 0 14px;font-size:13.5px;line-height:1.7;color:#3d382f;font-family:${SITE_FONT_BODY};">${line}</p>`)
    .join('')

  const factsBlock = facts.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;border:1px solid ${SITE_BORDER};border-radius:10px;">
        <tr>
          ${facts.map((f, i) => `
            <td style="padding:11px 14px;${i < facts.length - 1 ? `border-right:1px solid ${SITE_BORDER};` : ''}" width="${Math.floor(100 / facts.length)}%">
              <p style="margin:0;font-size:9.5px;text-transform:uppercase;letter-spacing:.09em;color:#a29c90;font-weight:700;font-family:${SITE_FONT_BODY};">${f.k}</p>
              <p style="margin:2px 0 0;font-size:12.5px;font-weight:700;color:${SITE_INK};font-family:${SITE_FONT_BODY};">${f.v}</p>
            </td>`).join('')}
        </tr>
      </table>`
    : ''

  const ctaBlock = cta
    ? `<tr><td style="padding:22px 0 0;">
        <a href="${cta.url}" style="display:inline-block;background:${SITE_ORANGE};color:#ffffff;text-decoration:none;font-weight:800;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;padding:13px 22px;border-radius:100px;font-family:${SITE_FONT_HEAD};">${cta.label} &#8594;</a>
      </td></tr>`
    : ''

  const footerBlock = `
    <p style="margin:24px 0 0;font-size:10.5px;line-height:1.7;color:#a29c90;font-family:${SITE_FONT_BODY};">TapMind Technologies &middot; Tap into Growth</p>
    ${footerNote ? `<p style="margin:2px 0 0;font-size:10.5px;line-height:1.7;color:#a29c90;font-family:${SITE_FONT_BODY};">${footerNote}</p>` : ''}`

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Archivo:wght@700;800;900&family=Inter:wght@400;500;600;700&display=swap');
    </style>
  </head>
  <body style="margin:0;padding:0;background:#faf9f7;font-family:${SITE_FONT_BODY};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf9f7;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${SITE_BORDER};border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:30px 30px 0;">
                <img src="${SITE_LOGO_URL}" alt="TapMind" height="30" style="display:block;height:30px;width:auto;border:0;margin-bottom:24px;" />
                <p style="margin:0 0 10px;font-size:10.5px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:#c23f0f;font-family:${SITE_FONT_HEAD};">${eyebrow}</p>
                <h1 style="margin:0;font-size:25px;font-weight:900;letter-spacing:-.01em;line-height:1.14;color:${SITE_INK};font-family:${SITE_FONT_HEAD};">${headingHtml}</h1>
                <div style="margin-top:16px;">${paragraphs}</div>
                ${factsBlock}
                <table role="presentation" cellpadding="0" cellspacing="0">${ctaBlock}</table>
                <div style="height:26px;border-bottom:1px solid ${SITE_BORDER};margin-top:26px;"></div>
                ${footerBlock}
              </td>
            </tr>
            <tr><td style="height:26px;"></td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

function textFromSiteLines(headingLines, lines, facts, cta, footerNote) {
  const parts = [headingLines.map((l) => l.text).join(' '), '', ...lines.map((l) => l.replace(/<[^>]+>/g, ''))]
  if (facts?.length) parts.push('', ...facts.map((f) => `${f.k}: ${f.v}`))
  if (cta) parts.push('', `${cta.label}: ${cta.url}`)
  parts.push('', 'TapMind Technologies · Tap into Growth')
  if (footerNote) parts.push(footerNote.replace(/<[^>]+>/g, ''))
  return parts.join('\n')
}

/** POST /public/website-leads confirmation — sent to the person who
 * submitted the "Get Started" form, right after their inquiry is recorded. */
export function websiteLeadWelcomeEmail({ firstName, companyName, mediationPlatform, submittedDateLabel }) {
  const eyebrow = 'Get Started — Received'
  const headingLines = [{ text: 'Thanks for reaching out.' }, { text: "We're on it.", accent: true }]
  const lines = [
    `Hi <b>${firstName}</b>, thanks for telling us about <b>${companyName}</b>. Our team reviews every submission by hand and typically replies within <b>1 business day</b> with next steps for your inventory.`,
  ]
  const facts = [
    { k: 'Submitted', v: submittedDateLabel },
    { k: 'Mediation', v: mediationPlatform || '—' },
    { k: 'Status', v: 'In review' },
  ]
  const cta = { label: 'Explore Site', url: 'https://new.tapmind.com/' }
  const footerNote = `You're receiving this because you submitted a form at tapmind.com. <a href="https://new.tapmind.com/company/contact" style="color:#a29c90;">Contact us</a>`
  return {
    html: renderSiteEmail({ eyebrow, headingLines, lines, facts, cta, footerNote }),
    text: textFromSiteLines(headingLines, lines, facts, cta, footerNote),
  }
}

/** Internal notification — sent to the BD Ops group mailbox the moment a
 * website lead comes in, so the team doesn't have to keep refreshing the
 * Website Leads list to notice a new one. Every submitted field goes in the
 * card (not just a subset) — this is the one place someone can read the
 * whole inquiry without opening the CRM. Dark/internal styling (renderEmail),
 * not the public site-styled template the visitor's own confirmation uses. */
export function websiteLeadInternalNotificationEmail({
  firstName, lastName, email, companyName, country, mediationPlatform,
  monthlyAdRequests, integrationPath, message, hearAboutUs, submittedDateLabel, reviewUrl,
}) {
  const heading = 'New Website Lead'
  const lines = [
    `A new "Get Started" submission just came in from <b>${companyName}</b>. Convert it to a Lead from the Website Leads module once reviewed.`,
  ]
  const facts = [
    { k: 'Submitted', v: submittedDateLabel },
    { k: 'Name', v: `${firstName} ${lastName}`.trim() || '—' },
    { k: 'Email', v: email || '—' },
    { k: 'Company / App', v: companyName || '—' },
    { k: 'HQ Country', v: country || '—' },
    { k: 'Current Mediation', v: mediationPlatform || '—' },
    { k: 'Monthly Ad Requests', v: monthlyAdRequests || '—' },
    { k: 'Integration Path', v: integrationPath || '—' },
    { k: 'Where They Heard About Us', v: hearAboutUs || '—' },
    { k: 'Message', v: message || '—' },
  ]
  const cta = reviewUrl ? { label: 'Review in CRM', url: reviewUrl } : undefined
  return {
    html: renderEmail({ heading, lines, facts, cta }),
    text: textFromLines(heading, lines, cta, undefined, facts),
  }
}

/** POST /public/publisher-referral confirmation — sent to the referrer,
 * right after their "Refer a Publisher" submission is recorded. */
export function publisherReferralThankYouEmail({ referrerFirstName, publisherName, publisherType, submittedDateLabel }) {
  const eyebrow = 'Refer a Publisher'
  const headingLines = [{ text: 'Referral received.' }, { text: 'Thanks for the intro.', accent: true }]
  const lines = [
    `Hi <b>${referrerFirstName}</b>, we've got your referral for <b>${publisherName}</b>. Our team will review it against our qualification criteria — if it's a match, you'll both earn a reward.`,
  ]
  const facts = [
    { k: 'Publisher', v: publisherName },
    { k: 'Type', v: publisherType || '—' },
    { k: 'Submitted', v: submittedDateLabel },
  ]
  const cta = { label: 'Refer another Publisher', url: 'https://new.tapmind.com/company/publisher-referral-program' }
  const footerNote = `You're receiving this because you referred a publisher at tapmind.com. <a href="https://new.tapmind.com/company/contact" style="color:#a29c90;">Contact us</a>`
  return {
    html: renderSiteEmail({ eyebrow, headingLines, lines, facts, cta, footerNote }),
    text: textFromSiteLines(headingLines, lines, facts, cta, footerNote),
  }
}

export function newAccountEmail({ name, email, tempPassword, loginUrl }) {
  const heading = 'Your TapMind CRM account is ready'
  const lines = [
    `Hi ${name},`,
    `An account has been created for you on TapMind CRM.`,
    `<b>Email:</b> ${email}<br/><b>Temporary password:</b> <code style="display:inline-block;margin-top:4px;background:${FIELD_BG};border:1px solid ${BORDER};color:${ORANGE};padding:4px 9px;font-family:${FONT_MONO};letter-spacing:1px;">${tempPassword}</code>`,
    `The first time you sign in, you'll be asked to set your own password before you can set up two-factor authentication.`,
  ]
  const cta = { label: 'Sign in to TapMind CRM', url: loginUrl }
  return { html: renderEmail({ heading, lines, cta }), text: textFromLines(heading, lines, cta) }
}

export function resetLinkEmail({ name, resetUrl, requestedByAdmin }) {
  const heading = 'Reset your TapMind CRM password'
  const lines = [
    `Hi ${name},`,
    requestedByAdmin
      ? `An Administrator requested a password reset for your TapMind CRM account.`
      : `We received a request to reset your TapMind CRM password.`,
    `Click below to choose a new password. This link expires in 24 hours.`,
  ]
  const cta = { label: 'Reset your password', url: resetUrl }
  const note = `If you didn't expect this email, you can safely ignore it — your password won't change.`
  return { html: renderEmail({ heading, lines, cta, note }), text: textFromLines(heading, lines, cta, note) }
}

export function meetingScheduledEmail({ name, title, leadName, dateTimeLabel, meetingUrl }) {
  const heading = 'A meeting has been scheduled with you'
  const lines = [
    `Hi ${name},`,
    `You've been added to <b>${title}</b>${leadName ? ` with lead <b>${leadName}</b>` : ''}.`,
    `<b>When:</b> ${dateTimeLabel}`,
  ]
  const cta = { label: 'View meeting', url: meetingUrl }
  return { html: renderEmail({ heading, lines, cta }), text: textFromLines(heading, lines, cta) }
}

const escHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/\n/g, '<br>')

/** Sent to every assignee when a meeting is moved via "Reschedule". */
export function meetingRescheduledEmail({ name, title, leadName, oldDateTimeLabel, dateTimeLabel, reason, meetingUrl }) {
  const heading = 'A meeting has been rescheduled'
  const lines = [
    `Hi ${name},`,
    `<b>${title}</b>${leadName ? ` with lead <b>${leadName}</b>` : ''} has been moved to a new time.`,
    `<b>Was:</b> <s>${oldDateTimeLabel}</s>`,
    `<b>Now:</b> ${dateTimeLabel}`,
    ...(reason ? [`<b>Reason:</b> ${escHtml(reason)}`] : []),
  ]
  const cta = { label: 'View meeting', url: meetingUrl }
  return { html: renderEmail({ heading, lines, cta }), text: textFromLines(heading, lines, cta) }
}

/** Sent to every assignee when a meeting is cancelled. */
export function meetingCancelledEmail({ name, title, leadName, dateTimeLabel, reason, meetingUrl }) {
  const heading = 'A meeting has been cancelled'
  const lines = [
    `Hi ${name},`,
    `<b>${title}</b>${leadName ? ` with lead <b>${leadName}</b>` : ''} scheduled for <b>${dateTimeLabel}</b> has been cancelled.`,
    ...(reason ? [`<b>Reason:</b> ${escHtml(reason)}`] : []),
  ]
  const cta = { label: 'View meeting', url: meetingUrl }
  return { html: renderEmail({ heading, lines, cta }), text: textFromLines(heading, lines, cta) }
}

/** Newsletter sign-up confirmation — sent once, right after a brand-new
 * subscription (not on a repeat/idempotent re-submit). */
export function newsletterThankYouEmail({ type }) {
  const eyebrow = type
  const headingLines = [{ text: "You're subscribed." }, { text: 'Welcome to the loop.', accent: true }]
  const lines = [
    `You'll now get <b>${type}</b> from TapMind — practical yield tips, product updates, and industry moves, straight to your inbox. No spam, unsubscribe any time.`,
  ]
  const cta = { label: 'Explore Site', url: 'https://new.tapmind.com/' }
  const footerNote = `You're receiving this because you subscribed at tapmind.com. <a href="https://new.tapmind.com/company/contact" style="color:#a29c90;">Contact us</a>`
  return {
    html: renderSiteEmail({ eyebrow, headingLines, lines, cta, footerNote }),
    text: textFromSiteLines(headingLines, lines, null, cta, footerNote),
  }
}

/** POC data-delivery digest — the full row list ships as an Excel attachment
 * (see pocDeliveryService.js), so the email body itself is just a short
 * summary rather than an inline table. */
export function pocDeliveryEmail({ name, companyCount, runDate, frequency }) {
  const heading = `Your ${frequency} company list — ${runDate}`
  const lines = [
    `Hi ${name}, your ${companyCount} assigned companies for this ${frequency === 'weekly' ? 'week' : 'day'} are attached as an Excel file.`,
    `Each row is one company property with Seller Name, Inventory Type, Domain/BundleID, App/Website Name, App Website, Developer Company URL, and Publisher Country.`,
  ]
  const note = `These companies are uniquely assigned to you and won't be sent to anyone else.`
  return { html: renderEmail({ heading, lines, note }), text: textFromLines(heading, lines, null, note) }
}
