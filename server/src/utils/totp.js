import { generateSecret, verify, generateURI } from 'otplib'
import QRCode from 'qrcode'

const ISSUER = 'TapMind CRM'
// epochTolerance is in SECONDS and symmetric (past + future) — 30 allows the
// previous/next 30s step too, tolerating small clock drift between the
// server and the user's phone (RFC 6238's standard 30s step).
const EPOCH_TOLERANCE_SECONDS = 30

export async function generateTotpSecret() {
  return generateSecret()
}

export async function verifyTotpToken(token, secret) {
  try {
    const result = await verify({ secret, token: String(token || '').trim(), epochTolerance: EPOCH_TOLERANCE_SECONDS })
    return !!result?.valid
  } catch {
    return false
  }
}

export async function buildQrCodeDataUrl(email, secret) {
  const uri = await generateURI({ secret, label: email, issuer: ISSUER })
  // Branded to match the dark/orange login theme — orange (#FF6A1F) modules
  // on a near-black background still has enough contrast to scan reliably
  // (comfortably above the ~3:1 ratio most QR readers tolerate), unlike a
  // literal black-on-white render which would clash with the page.
  return QRCode.toDataURL(uri, {
    width: 320,
    margin: 1,
    color: { dark: '#FF6A1F', light: '#0B0B0B' },
  })
}
