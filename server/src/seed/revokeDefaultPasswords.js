/**
 * Security: revokes the old shared default password on every account still
 * using it (it was publicly exposed via the removed /api/auth/demo-users).
 * Each affected account gets a random password nobody knows; users set a new
 * one with "Forgot password" on the login page (or an admin sends a reset
 * link from Access Management → Users). Existing logged-in sessions stay
 * valid. Every change is recorded in the Master Log. Safe to re-run.
 *
 *   cd server && npm run security:revoke-default-passwords
 */
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { logActivity } from '../utils/activityLog.js'
import { DEMO_PASSWORD } from './orgData.js'

async function main() {
  const users = await query('SELECT id, name, email, status, password_hash FROM users')
  let revoked = 0
  for (const u of users) {
    if (!u.password_hash || !(await bcrypt.compare(DEMO_PASSWORD, u.password_hash))) continue
    const randomHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
    await query('UPDATE users SET password_hash = :h, updated_at = NOW() WHERE id = :id', { id: u.id, h: randomHash })
    await logActivity({
      module: 'Auth', recordId: u.id, recordLabel: u.name, action: 'updated',
      detail: `Security fix: default password revoked for ${u.email} — set a new one via "Forgot password"`,
      user: { id: null, name: 'System' },
    })
    console.log(`revoked: ${u.name} <${u.email}> (${u.status})`)
    revoked++
  }
  console.log(revoked ? `Done — ${revoked} account(s) revoked.` : 'No accounts use the default password. Nothing to do.')
  process.exit(0)
}

main().catch((err) => { console.error(err); process.exit(1) })
