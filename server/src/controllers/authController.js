import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { signToken, signPendingToken, startSession, endSession } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { logActivity } from '../utils/activityLog.js'
import { passwordPolicyError, generateResetToken } from '../utils/password.js'
import { sendMail } from '../utils/mail.js'
import { resetLinkEmail } from '../utils/emailTemplate.js'
import { encryptSecret, decryptSecret } from '../utils/totpCrypto.js'
import { generateTotpSecret, verifyTotpToken, buildQrCodeDataUrl } from '../utils/totp.js'
import { generateBackupCodes, matchBackupCode } from '../utils/backupCodes.js'
import { lockoutRemainingSeconds, recordLoginFailure, clearLoginFailures } from '../utils/loginLockout.js'

const APP_URL = (process.env.APP_URL || 'http://localhost:4001').replace(/\/$/, '')

function publicUser(row) {
  const privileges = typeof row.privileges === 'string' ? JSON.parse(row.privileges) : row.privileges
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    team: row.team,
    subTeam: row.sub_team,
    title: row.title,
    roleId: row.role_id,
    roleName: row.role_name,
    isRoot: !!row.is_root,
    isSuper: !!row.is_super,
    isTeamLead: !!row.is_team_lead,
    avatarColor: row.avatar_color,
    mustResetPassword: !!row.must_reset_password,
    totpEnabled: !!row.totp_enabled,
    totpSetupCompleted: !!row.totp_setup_completed,
    privileges,
  }
}

function isTotpManager(user) {
  return !!(user?.isRoot || user?.isSuper)
}

/** Shared guard for the 2FA verify endpoints — same lockout pool as the
 * password step. Returns true (having already responded) if locked. */
async function blockIfLockedOut(res, userId) {
  const remaining = await lockoutRemainingSeconds(userId)
  if (remaining > 0) {
    res.status(429).json({
      error: 'Too many failed attempts. Please wait before trying again.',
      locked: true,
      remainingSeconds: remaining,
    })
    return true
  }
  return false
}

async function loadUserById(id) {
  const rows = await query(
    `SELECT u.*, r.name AS role_name, r.privileges
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE u.id = :id AND u.status = 'Active' LIMIT 1`,
    { id }
  )
  return rows[0] || null
}

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {}
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' })
  }

  const rows = await query(
    `SELECT u.*, r.name AS role_name, r.privileges
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE LOWER(u.email) = :email AND u.status = 'Active' LIMIT 1`,
    { email: String(email).trim().toLowerCase() }
  )
  if (!rows.length) {
    await logActivity({
      module: 'Auth',
      recordId: 'login',
      recordLabel: String(email || '').trim().toLowerCase() || 'unknown',
      action: 'login_failed',
      detail: `Failed login attempt for ${String(email || '').trim()}`,
      user: { id: null, name: String(email || 'unknown') },
    })
    return res.status(401).json({ error: 'Invalid email or password.' })
  }

  const user = rows[0]

  const remaining = await lockoutRemainingSeconds(user.id)
  if (remaining > 0) {
    return res.status(429).json({
      error: 'Too many failed attempts. Please wait before trying again.',
      locked: true,
      remainingSeconds: remaining,
    })
  }

  const ok = await bcrypt.compare(password, user.password_hash)
  if (!ok) {
    const failure = await recordLoginFailure(user.id)
    await logActivity({
      module: 'Auth',
      recordId: user.id,
      recordLabel: user.name,
      action: 'login_failed',
      detail: `Failed login attempt for ${user.email} (${user.role_name})${failure.locked ? ' — account locked for 2 minutes' : ''}`,
      user: { id: user.id, name: user.name },
    })
    if (failure.locked) {
      return res.status(429).json({
        error: 'Too many failed attempts. Please wait before trying again.',
        locked: true,
        remainingSeconds: failure.remainingSeconds,
      })
    }
    return res.status(401).json({ error: 'Invalid email or password.', attemptsLeft: failure.attemptsLeft })
  }
  await clearLoginFailures(user.id)

  // A temp password (admin-created account, or an admin-issued reset link)
  // must be replaced BEFORE anything else — including 2FA enrollment. Check
  // this ahead of the TOTP branching below, so a new user can never reach
  // (and enroll 2FA against) their temporary password.
  if (user.must_reset_password) {
    return res.json({
      requiresPasswordReset: true,
      pendingToken: signPendingToken(user.id, 'password-reset'),
    })
  }

  return resolveNextAuthStep(user, res)
})

// Three states: never finished 2FA setup (mandatory, mirrors totp_secret
// being reused-but-unconfirmed) -> force setup; finished setup but a
// Root/Super has since turned enforcement off -> skip straight to a real
// session, leaving the secret intact for a future re-enable; finished setup
// and still enforced -> require the OTP step. Only the middle case issues a
// token directly — the other two always go through a pending token first.
// Shared by login() (once must_reset_password is already satisfied) and
// completeForcedPasswordReset() below (right after it becomes satisfied).
async function resolveNextAuthStep(user, res) {
  if (!user.totp_setup_completed) {
    return res.json({
      requires2FASetup: true,
      pendingToken: signPendingToken(user.id, 'totp-setup'),
    })
  }
  if (!user.totp_enabled) {
    const pub = publicUser(user)
    await logActivity({
      module: 'Auth', recordId: user.id, recordLabel: user.name,
      action: 'login',
      detail: `${user.name} (${user.role_name}) signed in — 2FA currently disabled by an administrator`,
      user: pub,
    })
    const sessionId = await startSession(user.id)
    return res.json({ token: signToken(user, sessionId), user: pub })
  }
  return res.json({
    requires2FA: true,
    pendingToken: signPendingToken(user.id, 'totp-login'),
  })
}

/** Step 1b (only when must_reset_password is set): the temp-password holder
 * picks their own password before ever reaching 2FA — completes the same
 * way login() would have, via resolveNextAuthStep. */
export const completeForcedPasswordReset = asyncHandler(async (req, res) => {
  const { password } = req.body || {}
  const policyError = passwordPolicyError(password)
  if (policyError) return res.status(400).json({ error: policyError })

  const user = await loadUserById(req.pendingUserId)
  if (!user) return res.status(404).json({ error: 'User not found.' })
  // Only accounts that really are on a temporary password may use this step.
  if (!user.must_reset_password) return res.status(400).json({ error: 'Invalid or expired session. Please sign in again.' })

  const passwordHash = await bcrypt.hash(password, 10)
  await query(
    `UPDATE users SET password_hash = :passwordHash, must_reset_password = 0, updated_at = NOW() WHERE id = :id`,
    { id: user.id, passwordHash }
  )
  await logActivity({
    module: 'Auth', recordId: user.id, recordLabel: user.name,
    action: 'updated', detail: `${user.name} set their own password (forced reset before first login)`,
    user: { id: user.id, name: user.name },
  })

  return resolveNextAuthStep(user, res)
})

/** Step 2a (first-time users): start 2FA setup — generates (or reuses an
 * unconfirmed) TOTP secret and returns a QR code + manual entry key. Gated
 * by the pending token from login(), so this only works for the account
 * that just passed the password check. */
export const totpSetupStart = asyncHandler(async (req, res) => {
  const user = await loadUserById(req.pendingUserId)
  if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' })
  // First-time setup only — never replace the secret of an account that has
  // already finished setup, or one still on a temporary password.
  if (user.totp_setup_completed || user.must_reset_password) return res.status(400).json({ error: 'Invalid or expired session. Please sign in again.' })

  let secret
  if (user.totp_secret && !user.totp_enabled) {
    secret = decryptSecret(user.totp_secret)
  } else {
    secret = await generateTotpSecret()
    await query(`UPDATE users SET totp_secret = :secret WHERE id = :id`, { id: user.id, secret: encryptSecret(secret) })
  }

  const qrCodeDataUrl = await buildQrCodeDataUrl(user.email, secret)
  res.json({ qrCodeDataUrl, manualKey: secret })
})

/** Step 2a confirm: verifies the first OTP, enables 2FA, issues the real
 * session token, and returns one-time backup codes. */
export const totpSetupVerify = asyncHandler(async (req, res) => {
  const user = await loadUserById(req.pendingUserId)
  if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' })
  if (user.totp_setup_completed || user.must_reset_password) return res.status(400).json({ error: 'Invalid or expired session. Please sign in again.' })
  if (await blockIfLockedOut(res, user.id)) return
  if (!user.totp_secret) return res.status(400).json({ error: 'Start 2FA setup first.' })

  const { otp } = req.body || {}
  const secret = decryptSecret(user.totp_secret)
  if (!(await verifyTotpToken(otp, secret))) {
    const failure = await recordLoginFailure(user.id)
    if (failure.locked) {
      return res.status(429).json({ error: 'Too many failed attempts. Please wait before trying again.', locked: true, remainingSeconds: failure.remainingSeconds })
    }
    return res.status(400).json({ error: 'Invalid or expired authenticator code.', attemptsLeft: failure.attemptsLeft })
  }
  await clearLoginFailures(user.id)

  const { plain: backupCodes, hashed } = await generateBackupCodes()
  await query(
    `UPDATE users SET totp_enabled = 1, totp_setup_completed = 1, totp_backup_codes = :codes WHERE id = :id`,
    { id: user.id, codes: JSON.stringify(hashed) }
  )

  const pub = publicUser({ ...user, totp_enabled: 1, totp_setup_completed: 1 })
  await logActivity({
    module: 'Auth', recordId: user.id, recordLabel: user.name,
    action: 'login',
    detail: `${user.name} (${user.role_name}) enabled 2FA and signed in`,
    user: pub,
  })

  const sessionId = await startSession(user.id)
  res.json({ token: signToken(user, sessionId), user: pub, backupCodes })
})

/** Step 2b (returning users): verifies the OTP against the already-enabled
 * secret and issues the real session token. */
export const totpVerify = asyncHandler(async (req, res) => {
  const user = await loadUserById(req.pendingUserId)
  if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' })
  if (await blockIfLockedOut(res, user.id)) return
  if (!user.totp_enabled || !user.totp_secret) return res.status(400).json({ error: '2FA is not set up for this account.' })

  const { otp } = req.body || {}
  const secret = decryptSecret(user.totp_secret)
  if (!(await verifyTotpToken(otp, secret))) {
    const failure = await recordLoginFailure(user.id)
    await logActivity({
      module: 'Auth', recordId: user.id, recordLabel: user.name,
      action: 'login_failed',
      detail: `${user.name} entered an invalid/expired authenticator code${failure.locked ? ' — account locked for 2 minutes' : ''}`,
      user: { id: user.id, name: user.name },
    })
    if (failure.locked) {
      return res.status(429).json({ error: 'Too many failed attempts. Please wait before trying again.', locked: true, remainingSeconds: failure.remainingSeconds })
    }
    return res.status(400).json({ error: 'Invalid or expired authenticator code.', attemptsLeft: failure.attemptsLeft })
  }
  await clearLoginFailures(user.id)

  const pub = publicUser(user)
  await logActivity({
    module: 'Auth', recordId: user.id, recordLabel: user.name,
    action: 'login',
    detail: `${user.name} (${user.role_name}) signed in`,
    user: pub,
  })
  const sessionId = await startSession(user.id)
  res.json({ token: signToken(user, sessionId), user: pub })
})

/** Recovery path: consumes one backup code in place of a TOTP code. */
export const totpRecover = asyncHandler(async (req, res) => {
  const user = await loadUserById(req.pendingUserId)
  if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' })
  if (await blockIfLockedOut(res, user.id)) return

  const { backupCode } = req.body || {}
  const codes = user.totp_backup_codes ? (typeof user.totp_backup_codes === 'string' ? JSON.parse(user.totp_backup_codes) : user.totp_backup_codes) : []
  const matched = await matchBackupCode(backupCode, codes)
  if (!matched) {
    const failure = await recordLoginFailure(user.id)
    await logActivity({
      module: 'Auth', recordId: user.id, recordLabel: user.name,
      action: 'login_failed',
      detail: `${user.name} entered an invalid backup code${failure.locked ? ' — account locked for 2 minutes' : ''}`,
      user: { id: user.id, name: user.name },
    })
    if (failure.locked) {
      return res.status(429).json({ error: 'Too many failed attempts. Please wait before trying again.', locked: true, remainingSeconds: failure.remainingSeconds })
    }
    return res.status(400).json({ error: 'Invalid or already-used backup code.', attemptsLeft: failure.attemptsLeft })
  }
  await clearLoginFailures(user.id)

  const remaining = codes.filter((c) => c !== matched)
  await query(`UPDATE users SET totp_backup_codes = :codes WHERE id = :id`, { id: user.id, codes: JSON.stringify(remaining) })

  const pub = publicUser(user)
  await logActivity({
    module: 'Auth', recordId: user.id, recordLabel: user.name,
    action: 'login',
    detail: `${user.name} signed in using a 2FA backup code (${remaining.length} remaining)`,
    user: pub,
  })
  const sessionId = await startSession(user.id)
  res.json({ token: signToken(user, sessionId), user: pub, backupCodesRemaining: remaining.length })
})

/** Authenticated (already-logged-in) 2FA status for the Security settings page. */
export const getTotpStatus = asyncHandler(async (req, res) => {
  const rows = await query(`SELECT totp_enabled, totp_setup_completed, totp_backup_codes FROM users WHERE id = :id`, { id: req.user.id })
  const row = rows[0] || {}
  const codes = row.totp_backup_codes ? (typeof row.totp_backup_codes === 'string' ? JSON.parse(row.totp_backup_codes) : row.totp_backup_codes) : []
  res.json({ enabled: !!row.totp_enabled, setupCompleted: !!row.totp_setup_completed, backupCodesRemaining: codes.length })
})

/** Disabling requires the current password so a hijacked/left-open session
 * can't be used to silently turn off 2FA. Root/Super only — Normal users
 * cannot disable their own 2FA at all. Leaves the secret/backup codes intact
 * so a later re-enable doesn't require the QR flow again. */
export const meTotpDisable = asyncHandler(async (req, res) => {
  if (!isTotpManager(req.user)) return res.status(403).json({ error: 'Only Root or Super Users can disable two-factor authentication.' })

  const { password } = req.body || {}
  const rows = await query(`SELECT password_hash FROM users WHERE id = :id`, { id: req.user.id })
  const ok = rows.length && (await bcrypt.compare(password || '', rows[0].password_hash))
  if (!ok) return res.status(401).json({ error: 'Incorrect password.' })

  await query(`UPDATE users SET totp_enabled = 0 WHERE id = :id`, { id: req.user.id })
  await logActivity({
    module: 'Auth', recordId: req.user.id, recordLabel: req.user.name,
    action: 'updated', detail: `${req.user.name} disabled their own two-factor authentication`, user: req.user,
  })
  res.json({ ok: true, message: 'Two-factor authentication disabled.' })
})

/** Invalidates all existing backup codes and issues a fresh set. Root/Super only. */
export const meTotpRegenerateBackupCodes = asyncHandler(async (req, res) => {
  if (!isTotpManager(req.user)) return res.status(403).json({ error: 'Only Root or Super Users can manage two-factor authentication.' })

  const { password } = req.body || {}
  const rows = await query(`SELECT password_hash, totp_enabled FROM users WHERE id = :id`, { id: req.user.id })
  if (!rows.length || !rows[0].totp_enabled) return res.status(400).json({ error: '2FA is not enabled.' })
  const ok = await bcrypt.compare(password || '', rows[0].password_hash)
  if (!ok) return res.status(401).json({ error: 'Incorrect password.' })

  const { plain: backupCodes, hashed } = await generateBackupCodes()
  await query(`UPDATE users SET totp_backup_codes = :codes WHERE id = :id`, { id: req.user.id, codes: JSON.stringify(hashed) })
  await logActivity({
    module: 'Auth', recordId: req.user.id, recordLabel: req.user.name,
    action: 'updated', detail: `${req.user.name} regenerated 2FA backup codes`, user: req.user,
  })
  res.json({ ok: true, backupCodes })
})

/** Security Module (Root/Super only) — lists every active user's 2FA state
 * so an admin can see who still needs to complete setup vs. who's enforced
 * vs. who's been exempted. */
export const listUsersTotpStatus = asyncHandler(async (req, res) => {
  if (!isTotpManager(req.user)) return res.status(403).json({ error: 'Only Root or Super Users can view this.' })

  const rows = await query(
    `SELECT id, name, email, team, title, is_root, is_super, totp_enabled, totp_setup_completed
     FROM users WHERE status = 'Active' ORDER BY name`
  )
  res.json({
    users: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      team: r.team,
      title: r.title,
      isRoot: !!r.is_root,
      isSuper: !!r.is_super,
      totpEnabled: !!r.totp_enabled,
      totpSetupCompleted: !!r.totp_setup_completed,
    })),
  })
})

/** Security Module (Root/Super only) — flips enforcement on/off for any
 * user, including the caller's own account. Pure toggle: never touches the
 * secret/backup codes, and never shows a QR code — re-enabling just resumes
 * requiring the code the user's authenticator app already has. Can't enable
 * a user who has never completed initial setup (nothing confirmed yet). */
export const setUserTotpEnabled = asyncHandler(async (req, res) => {
  if (!isTotpManager(req.user)) return res.status(403).json({ error: 'Only Root or Super Users can manage two-factor authentication.' })

  const { userId } = req.params
  const { enabled } = req.body || {}
  const target = await loadUserById(userId)
  if (!target) return res.status(404).json({ error: 'User not found.' })
  if (enabled && !target.totp_setup_completed) {
    return res.status(400).json({ error: `${target.name} hasn't completed their own 2FA setup yet — they'll be prompted automatically on their next login.` })
  }

  await query(`UPDATE users SET totp_enabled = :enabled WHERE id = :id`, { id: target.id, enabled: enabled ? 1 : 0 })
  await logActivity({
    module: 'Auth', recordId: target.id, recordLabel: target.name,
    action: 'updated',
    detail: `${req.user.name} ${enabled ? 'enabled' : 'disabled'} two-factor authentication for ${target.name}`,
    user: req.user,
  })
  res.json({ ok: true, message: `Two-factor authentication ${enabled ? 'enabled' : 'disabled'} for ${target.name}.` })
})

export const logout = asyncHandler(async (req, res) => {
  await endSession(req.user.id)
  await logActivity({
    module: 'Auth',
    recordId: req.user.id,
    recordLabel: req.user.name,
    action: 'logout',
    detail: `${req.user.name} (${req.user.roleName || req.user.team}) signed out`,
    user: req.user,
  })
  res.json({ ok: true, message: 'Signed out.' })
})

export const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user })
})

/** Authenticated user sets their own new password (used for the forced first-login reset). */
export const setOwnPassword = asyncHandler(async (req, res) => {
  const { password } = req.body || {}
  const policyError = passwordPolicyError(password)
  if (policyError) return res.status(400).json({ error: policyError })

  const passwordHash = await bcrypt.hash(password, 10)
  await query(
    `UPDATE users SET password_hash = :passwordHash, must_reset_password = 0, updated_at = NOW() WHERE id = :id`,
    { id: req.user.id, passwordHash }
  )
  await logActivity({
    module: 'Auth', recordId: req.user.id, recordLabel: req.user.name,
    action: 'updated', detail: `${req.user.name} set a new password`, user: req.user,
  })
  res.json({ ok: true, message: 'Password updated.' })
})

/**
 * Public, self-service — user requests their own reset link. Always returns
 * a generic success message regardless of whether the email exists, so this
 * can't be used to enumerate registered accounts.
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const generic = { ok: true, message: 'If that email is registered, a reset link has been sent.' }
  if (!email) return res.json(generic)

  const rows = await query(`SELECT id, name, email FROM users WHERE LOWER(email) = :email AND status = 'Active' LIMIT 1`, { email })
  if (!rows.length) return res.json(generic)
  const user = rows[0]

  const token = generateResetToken()
  await query(
    `UPDATE users SET reset_token = :token, reset_token_expires = DATE_ADD(NOW(), INTERVAL 24 HOUR) WHERE id = :id`,
    { id: user.id, token }
  )

  const resetUrl = `${APP_URL}/#/reset-password?token=${token}`
  const { html, text } = resetLinkEmail({ name: user.name, resetUrl, requestedByAdmin: false })
  await sendMail({
    to: user.email,
    subject: 'Reset your TapMind CRM password',
    html,
    text,
  }).catch(() => {})

  await logActivity({
    module: 'Auth', recordId: user.id, recordLabel: user.name,
    action: 'updated', detail: `${user.name} requested a password reset`, user: { id: user.id, name: user.name },
  })

  res.json(generic)
})

/** Public — completes a password reset started via an admin-issued reset link. */
export const resetPasswordWithToken = asyncHandler(async (req, res) => {
  const { token, password } = req.body || {}
  if (!token) return res.status(400).json({ error: 'Reset token is required.' })
  const policyError = passwordPolicyError(password)
  if (policyError) return res.status(400).json({ error: policyError })

  const rows = await query(
    `SELECT * FROM users WHERE reset_token = :token AND reset_token_expires > NOW() LIMIT 1`,
    { token }
  )
  if (!rows.length) return res.status(400).json({ error: 'This reset link is invalid or has expired.' })
  const user = rows[0]

  const passwordHash = await bcrypt.hash(password, 10)
  await query(
    `UPDATE users SET password_hash = :passwordHash, must_reset_password = 0,
      reset_token = NULL, reset_token_expires = NULL, active_session_id = NULL,
      failed_login_attempts = 0, lockout_until = NULL, updated_at = NOW()
     WHERE id = :id`,
    { id: user.id, passwordHash }
  )
  await logActivity({
    module: 'Auth', recordId: user.id, recordLabel: user.name,
    action: 'updated', detail: `${user.name} reset their password via reset link`, user: { id: user.id, name: user.name },
  })
  res.json({ ok: true, message: 'Password reset. You can now log in.' })
})

