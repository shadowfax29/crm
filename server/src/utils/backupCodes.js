import crypto from 'crypto'
import bcrypt from 'bcryptjs'

const CODE_COUNT = 10
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I ambiguity

function randomCode() {
  let code = ''
  const bytes = crypto.randomBytes(10)
  for (let i = 0; i < 10; i += 1) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]
  return `${code.slice(0, 5)}-${code.slice(5)}`
}

/** Generates fresh plaintext backup codes (shown to the user exactly once)
 * plus their bcrypt hashes (what actually gets stored). */
export async function generateBackupCodes() {
  const plain = Array.from({ length: CODE_COUNT }, randomCode)
  const hashed = await Promise.all(plain.map((c) => bcrypt.hash(c, 10)))
  return { plain, hashed }
}

/** Checks `submitted` against a list of stored bcrypt hashes; returns the
 * matched hash (to remove/consume) or null. */
export async function matchBackupCode(submitted, hashedCodes) {
  const clean = String(submitted || '').trim().toUpperCase()
  for (const hash of hashedCodes || []) {
    // eslint-disable-next-line no-await-in-loop
    if (await bcrypt.compare(clean, hash)) return hash
  }
  return null
}
