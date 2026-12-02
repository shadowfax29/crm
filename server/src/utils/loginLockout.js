import { query } from '../config/db.js'

// Shared across the whole login flow — wrong password, wrong TOTP code
// during setup or verify, wrong backup code — all count toward the same
// threshold, matching a single "someone is guessing this account" signal
// rather than three separate counters.
const MAX_ATTEMPTS = 3
const LOCKOUT_SECONDS = 120

/** Seconds remaining on an active lockout, computed entirely in SQL against
 * the DB's own (IST-pinned) clock — never in JS/Node, whose OS timezone can
 * differ between dev and production and would silently skew the countdown. */
export async function lockoutRemainingSeconds(userId) {
  const [row] = await query(
    `SELECT GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), lockout_until)) AS remaining
     FROM users WHERE id = :id AND lockout_until IS NOT NULL`,
    { id: userId }
  )
  return row ? Number(row.remaining) : 0
}

/** Records one failed attempt; once it hits the threshold, locks the account
 * for LOCKOUT_SECONDS and resets the counter so the next window starts
 * clean. Returns whether this specific failure just triggered the lock. */
export async function recordLoginFailure(userId) {
  const [row] = await query('SELECT failed_login_attempts FROM users WHERE id = :id', { id: userId })
  const attempts = (row?.failed_login_attempts || 0) + 1
  if (attempts >= MAX_ATTEMPTS) {
    await query(
      `UPDATE users SET failed_login_attempts = 0, lockout_until = DATE_ADD(NOW(), INTERVAL :secs SECOND) WHERE id = :id`,
      { id: userId, secs: LOCKOUT_SECONDS }
    )
    return { locked: true, remainingSeconds: LOCKOUT_SECONDS }
  }
  await query('UPDATE users SET failed_login_attempts = :n WHERE id = :id', { id: userId, n: attempts })
  return { locked: false, attemptsLeft: MAX_ATTEMPTS - attempts }
}

/** Clears the counter and any lockout — called on any successful step. */
export async function clearLoginFailures(userId) {
  await query('UPDATE users SET failed_login_attempts = 0, lockout_until = NULL WHERE id = :id', { id: userId })
}
