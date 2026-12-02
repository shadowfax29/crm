import crypto from 'crypto'

/** Industry-standard-ish policy: 8+ chars, upper, lower, digit, symbol. */
export function passwordPolicyError(password) {
  const p = String(password || '')
  if (p.length < 8) return 'Password must be at least 8 characters.'
  if (!/[a-z]/.test(p)) return 'Password must include a lowercase letter.'
  if (!/[A-Z]/.test(p)) return 'Password must include an uppercase letter.'
  if (!/[0-9]/.test(p)) return 'Password must include a number.'
  if (!/[^A-Za-z0-9]/.test(p)) return 'Password must include a special character.'
  return null
}

/** Random temporary password that already satisfies the policy above. */
export function generateTempPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%&*'
  const pick = (set) => set[crypto.randomInt(set.length)]
  const all = upper + lower + digits + symbols
  const required = [pick(upper), pick(lower), pick(digits), pick(symbols)]
  const rest = Array.from({ length: 6 }, () => pick(all))
  const chars = [...required, ...rest]
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

export function generateResetToken() {
  return crypto.randomBytes(32).toString('hex')
}
