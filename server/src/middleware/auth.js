import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import { query, authQuery } from '../config/db.js'

// A JWT alone can't be revoked before it expires, so "only one active
// session per user, and a new login on another device instantly kicks out
// the old one" needs a server-side pointer: every real login persists a
// fresh random sessionId as the user's *only* valid one and embeds it in the
// token; authRequired below rejects any token whose sessionId doesn't match
// what's currently on the user row, regardless of whether the JWT itself is
// still technically unexpired.
export async function startSession(userId) {
  const sessionId = crypto.randomUUID()
  await query(`UPDATE users SET active_session_id = :sessionId WHERE id = :id`, { id: userId, sessionId })
  return sessionId
}

export async function endSession(userId) {
  await query(`UPDATE users SET active_session_id = NULL WHERE id = :id`, { id: userId })
}

export function signToken(user, sessionId) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      team: user.team,
      roleId: user.role_id,
      isRoot: !!user.is_root,
      sessionId,
    },
    process.env.JWT_SECRET || 'dev-secret',
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  )
}

// Issued after username/password succeed but before TOTP is verified. Scoped
// to a single `purpose` and short-lived so it's useless for anything but
// finishing that one specific 2FA step — authRequired below refuses any
// token carrying a `purpose` claim, so this can never be used as a session
// token even if intercepted.
export function signPendingToken(userId, purpose) {
  return jwt.sign(
    { id: userId, purpose },
    process.env.JWT_SECRET || 'dev-secret',
    { expiresIn: '10m' }
  )
}

export function pendingAuthRequired(purpose) {
  return (req, res, next) => {
    try {
      const header = req.headers.authorization || ''
      const token = header.startsWith('Bearer ') ? header.slice(7) : null
      if (!token) return res.status(401).json({ error: 'Authentication required.' })
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret')
      if (payload.purpose !== purpose) return res.status(401).json({ error: 'Invalid or expired session.' })
      req.pendingUserId = payload.id
      next()
    } catch {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' })
    }
  }
}

// SESSION_INVALID is a distinct signal from a plain "not logged in" 401 —
// the frontend uses it to show a global "Session Expired"-family popup and
// force a clean logout, rather than treating it as e.g. a failed login
// attempt. `reason` tells the frontend WHICH of the 4 messages to show —
// never collapse these into one generic message, the whole point is that
// the user sees an accurate explanation for why they were signed out.
const REASONS = {
  SESSION_EXPIRED: 'Your session has expired. Please log in again to continue.',
  ANOTHER_DEVICE_LOGIN: 'Your account was signed in from another device. This session has been signed out.',
  LOGOUT_ANOTHER_TAB: 'You have been signed out from another browser tab. Please log in again to continue.',
}

function sessionInvalid(res, reason) {
  return res.status(401).json({ error: REASONS[reason], code: 'SESSION_INVALID', reason })
}

export async function authRequired(req, res, next) {
  try {
    const header = req.headers.authorization || ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : null
    if (!token) return res.status(401).json({ error: 'Authentication required.' })

    let payload
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret')
    } catch {
      // Covers a genuinely time-expired token and any malformed/invalid one
      // alike — both mean "this token can no longer be used", which reads
      // to the user as the same thing: their session expired.
      return sessionInvalid(res, 'SESSION_EXPIRED')
    }
    // A pending (pre-2FA) token must never be usable as a real session token.
    if (payload.purpose) return res.status(401).json({ error: 'Two-factor authentication required.' })

    // Auth pool: the session check runs on EVERY request, so it must never
    // queue behind heavy queries on the main pool (see config/db.js).
    const rows = await authQuery(
      `SELECT u.*, r.name AS role_name, r.privileges, r.data_count_per_user
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = :id AND u.status = 'Active' LIMIT 1`,
      { id: payload.id }
    )
    if (!rows.length) return sessionInvalid(res, 'SESSION_EXPIRED')

    const u = rows[0]
    if (u.active_session_id !== payload.sessionId) {
      // NULL means logout() ran (cleared it deliberately) — a non-null but
      // different value means a fresh login elsewhere overwrote it. Same
      // JWT-validity failure, two very different reasons for the user.
      return sessionInvalid(res, u.active_session_id ? 'ANOTHER_DEVICE_LOGIN' : 'LOGOUT_ANOTHER_TAB')
    }

    req.user = {
      id: u.id,
      name: u.name,
      email: u.email,
      team: u.team,
      subTeam: u.sub_team,
      title: u.title,
      roleId: u.role_id,
      roleName: u.role_name,
      isRoot: !!u.is_root,
      isSuper: !!u.is_super,
      isTeamLead: !!u.is_team_lead,
      mustResetPassword: !!u.must_reset_password,
      privileges: typeof u.privileges === 'string' ? JSON.parse(u.privileges) : u.privileges,
      dataCountPerUser: u.data_count_per_user || null,
    }
    next()
  } catch (err) {
    return sessionInvalid(res, 'SESSION_EXPIRED')
  }
}

export function can(user, module, action) {
  if (user?.isRoot) return true
  return !!user?.privileges?.[module]?.[action]
}

export function requirePrivilege(module, action) {
  return (req, res, next) => {
    if (!can(req.user, module, action)) {
      return res.status(403).json({ error: `Missing privilege: ${module}.${action}` })
    }
    next()
  }
}
