import crypto from 'crypto'

// TOTP secrets must be reversible (the server needs the plaintext to compute
// the current code), unlike passwords — so they can't be bcrypt-hashed. This
// encrypts them at rest with a server-only key instead of storing them in
// the clear, using AES-256-GCM (authenticated, so tampering is detectable).
const ALGO = 'aes-256-gcm'

function getKey() {
  const raw = process.env.TOTP_ENC_KEY
  if (!raw || raw.length !== 64) {
    throw new Error('TOTP_ENC_KEY must be set to a 64-character hex string (32 bytes). Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"')
  }
  return Buffer.from(raw, 'hex')
}

export function encryptSecret(plainText) {
  const key = getKey()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv(ALGO, key, iv)
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return Buffer.concat([iv, authTag, encrypted]).toString('base64')
}

export function decryptSecret(payload) {
  const key = getKey()
  const buf = Buffer.from(payload, 'base64')
  const iv = buf.subarray(0, 12)
  const authTag = buf.subarray(12, 28)
  const encrypted = buf.subarray(28)
  const decipher = crypto.createDecipheriv(ALGO, key, iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
}
