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
  // Standard black-on-white: camera QR scanners are tuned and tested against
  // this almost exclusively, so it decodes far more reliably in practice
  // than a stylized brand-color render, even one that passes contrast math.
  // Generated at the exact size it's displayed at (220, see Login.jsx) so
  // the browser never has to rescale it and risk softening/aliasing modules.
  return QRCode.toDataURL(uri, {
    width: 220,
    margin: 1,
    color: { dark: '#000000', light: '#FFFFFF' },
  })
}
