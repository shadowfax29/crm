import nodemailer from 'nodemailer'

let transporter = null
let warnedMissingConfig = false

function getTransporter() {
  if (transporter) return transporter
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD) return null

  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  })
  return transporter
}

export function isMailConfigured() {
  return !!getTransporter()
}

/**
 * Sends an email if SMTP is configured; otherwise logs and returns
 * { sent: false } so callers can fall back to showing the content in the UI
 * instead of pretending delivery happened.
 */
export async function sendMail({ to, subject, html, text, attachments }) {
  const t = getTransporter()
  if (!t) {
    if (!warnedMissingConfig) {
      console.warn('[mail] SMTP not configured (SMTP_HOST/SMTP_USER/SMTP_PASSWORD) — emails will not be sent.')
      warnedMissingConfig = true
    }
    return { sent: false }
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER
  await t.sendMail({ from, to, subject, html, text, attachments })
  return { sent: true }
}
