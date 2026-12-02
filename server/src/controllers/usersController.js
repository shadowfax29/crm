import bcrypt from 'bcryptjs'
import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'
import { passwordPolicyError, generateTempPassword, generateResetToken } from '../utils/password.js'
import { sendMail } from '../utils/mail.js'
import { newAccountEmail, resetLinkEmail } from '../utils/emailTemplate.js'

const APP_URL = (process.env.APP_URL || 'http://localhost:4001').replace(/\/$/, '')

/** Must stay in sync with APP_MODULES keys in src/constants/modules.js */
const MODULE_KEYS = [
  'dashboard', 'masterData', 'companies', 'strategies', 'contacts',
  'leads', 'accounts', 'deals', 'meetings', 'liveAccounts', 'insertionOrders',
  'access', 'masterLog',
]

const AVATAR_COLORS = ['#e85417', '#e0663b', '#0ea472', '#8b5cf6', '#d97757', '#0ea5e9', '#f59e0b']

function sanitizePrivileges(input) {
  const src = input && typeof input === 'object' ? input : {}
  const out = {}
  for (const key of MODULE_KEYS) {
    const row = src[key] || {}
    out[key] = {
      view: !!row.view,
      create: !!row.create,
      edit: !!row.edit,
      delete: !!row.delete,
    }
  }
  return out
}

// `title` may be a single value or a comma-separated list (e.g. "SDM,SDR,AM")
// — used by assignment dropdowns that need users across several titles at once.
function inClause(column, value, params, prefix) {
  const list = String(value).split(',').map((t) => t.trim()).filter(Boolean)
  if (!list.length) return ''
  const placeholders = list.map((t, i) => {
    params[`${prefix}${i}`] = t
    return `:${prefix}${i}`
  })
  return ` AND ${column} IN (${placeholders.join(',')})`
}
const titleInClause = (title, params, prefix) => inClause('title', title, params, prefix)

export const listUsers = asyncHandler(async (req, res) => {
  const { team, subTeam, title } = req.query

  if (!can(req.user, 'access', 'view') && !req.user.isRoot) {
    // Limited directory for assignment dropdowns
    let sql = `SELECT id, name, email, team, sub_team, title, is_team_lead
               FROM users WHERE status = 'Active'`
    const params = {}
    if (team) sql += inClause('team', team, params, 'tm')
    if (subTeam) {
      sql += ' AND sub_team = :subTeam'
      params.subTeam = subTeam
    }
    if (title) sql += titleInClause(title, params, 't')
    sql += ' ORDER BY team, sub_team, name'
    const rows = await query(sql, params)
    return res.json({ data: rows })
  }

  // Full directory (access:view users, e.g. Root) — still honors the same
  // optional filters so assignment dropdowns behave the same regardless of
  // who's logged in, while a plain call with no filters still lists everyone
  // (the Access Management user list's normal use).
  let sql = `SELECT u.id, u.name, u.email, u.team, u.sub_team, u.title, u.is_root, u.is_super, u.is_team_lead, u.status,
            u.role_id, r.name AS role_name, u.avatar_color, u.created_at
     FROM users u JOIN roles r ON r.id = u.role_id WHERE 1=1`
  const params = {}
  if (team) sql += inClause('u.team', team, params, 'tm')
  if (subTeam) {
    sql += ' AND u.sub_team = :subTeam'
    params.subTeam = subTeam
  }
  if (title) sql += titleInClause(title, params, 't').replace('AND title', 'AND u.title')
  // Assignment dropdowns (filtered calls) must never offer deactivated users;
  // the unfiltered Access Management list still shows everyone.
  if (team || subTeam || title) sql += " AND u.status = 'Active'"
  sql += ' ORDER BY u.team, u.sub_team, u.name'
  const rows = await query(sql, params)
  res.json({ data: rows })
})

export const listRoles = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const rows = await query('SELECT * FROM roles ORDER BY name')
  res.json({
    data: rows.map((r) => ({
      ...r,
      privileges: typeof r.privileges === 'string' ? JSON.parse(r.privileges) : r.privileges,
    })),
  })
})

export const listSdPods = asyncHandler(async (_req, res) => {
  const rows = await query(
    `SELECT id, name, title, sub_team, email FROM users
     WHERE team = 'SD' AND title IN ('SDM','SDR','SDA') AND status = 'Active'
     ORDER BY sub_team, title DESC`
  )
  const pods = {}
  rows.forEach((u) => {
    if (!pods[u.sub_team]) pods[u.sub_team] = { key: u.sub_team, sdm: null, sdr: null, sda: null }
    if (u.title === 'SDM') pods[u.sub_team].sdm = u
    if (u.title === 'SDR' || u.title === 'SDA') pods[u.sub_team].sdr = u
  })
  res.json({ data: Object.values(pods) })
})

/** List active SD users by title SDM or SDR for lead assignment */
export const listByTitle = asyncHandler(async (req, res) => {
  const title = req.query.title
  if (!['SDM', 'SDR'].includes(title)) {
    return res.status(400).json({ error: 'title must be SDM or SDR' })
  }
  const rows = await query(
    `SELECT id, name, email, title, sub_team, team
     FROM users WHERE team = 'SD' AND title = :title AND status = 'Active'
     ORDER BY sub_team, name`,
    { title }
  )
  res.json({ data: rows })
})

function roleRow(row) {
  return {
    ...row,
    privileges: typeof row.privileges === 'string' ? JSON.parse(row.privileges) : row.privileges,
  }
}

export const createRole = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'create')) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  const name = String(b.name || '').trim()
  if (!name) return res.status(400).json({ error: 'Role name is required.' })

  const clash = await query('SELECT id FROM roles WHERE LOWER(name) = LOWER(:name) LIMIT 1', { name })
  if (clash.length) return res.status(409).json({ error: 'A role with this name already exists.' })

  const id = newId('ROLE')
  const privileges = sanitizePrivileges(b.privileges)
  await query(
    `INSERT INTO roles (id, name, description, is_system, status, privileges, data_count_per_user, team)
     VALUES (:id, :name, :description, 0, :status, :privileges, :dataCountPerUser, :team)`,
    {
      id,
      name,
      description: b.description || null,
      status: b.status === 'Inactive' ? 'Inactive' : 'Active',
      privileges: JSON.stringify(privileges),
      dataCountPerUser: b.dataCountPerUser || null,
      team: b.team || null,
    }
  )

  await logActivity({
    module: 'Access', recordId: id, recordLabel: name,
    action: 'created', detail: `${req.user.name} created role "${name}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM roles WHERE id = :id', { id })
  res.status(201).json({ role: roleRow(rows[0]) })
})

export const updateRole = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'edit')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM roles WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Role not found.' })
  const current = roleRow(existing[0])
  const b = req.body || {}

  let name = current.name
  let privileges = current.privileges
  if (!current.is_system) {
    name = String(b.name ?? current.name).trim()
    if (!name) return res.status(400).json({ error: 'Role name is required.' })
    const clash = await query(
      'SELECT id FROM roles WHERE LOWER(name) = LOWER(:name) AND id <> :id LIMIT 1',
      { name, id }
    )
    if (clash.length) return res.status(409).json({ error: 'A role with this name already exists.' })
    privileges = sanitizePrivileges(b.privileges ?? current.privileges)
  }
  const status = b.status === 'Inactive' ? 'Inactive' : 'Active'
  const description = b.description ?? current.description
  const dataCountPerUser = b.dataCountPerUser ?? current.data_count_per_user
  const team = b.team ?? current.team

  await query(
    `UPDATE roles SET name = :name, description = :description, status = :status,
      privileges = :privileges, data_count_per_user = :dataCountPerUser, team = :team, updated_at = NOW()
     WHERE id = :id`,
    { id, name, description, status, privileges: JSON.stringify(privileges), dataCountPerUser: dataCountPerUser || null, team: team || null }
  )

  await logActivity({
    module: 'Access', recordId: id, recordLabel: name,
    action: 'updated', detail: `${req.user.name} updated role "${name}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM roles WHERE id = :id', { id })
  res.json({ role: roleRow(rows[0]) })
})

export const deleteRole = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'delete')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM roles WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Role not found.' })
  const current = existing[0]
  if (current.is_system) return res.status(400).json({ error: 'System roles cannot be deleted.' })

  const assigned = await query('SELECT COUNT(*) AS n FROM users WHERE role_id = :id', { id })
  if (assigned[0]?.n > 0) {
    return res.status(409).json({ error: 'Reassign users before deleting this role.' })
  }

  await query('DELETE FROM roles WHERE id = :id', { id })
  await logActivity({
    module: 'Access', recordId: id, recordLabel: current.name,
    action: 'deleted', detail: `${req.user.name} deleted role "${current.name}"`, user: req.user,
  })
  res.json({ ok: true, message: `Role "${current.name}" deleted.` })
})

export const createUser = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'create')) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  const name = String(b.name || '').trim()
  const email = String(b.email || '').trim().toLowerCase()
  if (!name) return res.status(400).json({ error: 'Name is required.' })
  if (!email) return res.status(400).json({ error: 'Email is required.' })
  if (!b.roleId) return res.status(400).json({ error: 'A role must be assigned.' })

  const role = await query('SELECT id FROM roles WHERE id = :id LIMIT 1', { id: b.roleId })
  if (!role.length) return res.status(400).json({ error: 'Selected role does not exist.' })

  const clash = await query('SELECT id FROM users WHERE LOWER(email) = :email LIMIT 1', { email })
  if (clash.length) return res.status(409).json({ error: 'A user with this email already exists.' })

  const makeRoot = !!b.isRoot && req.user.isSuper
  if (b.isRoot && !req.user.isSuper) {
    return res.status(403).json({ error: 'Only the Super User can create Root users.' })
  }

  const id = newId('USR')
  const tempPassword = generateTempPassword()
  const passwordHash = await bcrypt.hash(tempPassword, 10)
  const avatarColor = b.avatarColor || AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]
  await query(
    `INSERT INTO users (id, name, email, password_hash, role_id, team, sub_team, title,
      is_root, is_team_lead, status, avatar_color, must_reset_password)
     VALUES (:id, :name, :email, :passwordHash, :roleId, :team, :subTeam, :title,
      :isRoot, 0, :status, :avatarColor, 1)`,
    {
      id,
      name,
      email,
      passwordHash,
      roleId: b.roleId,
      team: b.team || '',
      subTeam: b.subTeam || null,
      title: b.title || '',
      isRoot: makeRoot ? 1 : 0,
      status: b.status === 'Inactive' ? 'Inactive' : 'Active',
      avatarColor,
    }
  )

  await logActivity({
    module: 'Access', recordId: id, recordLabel: name,
    action: 'created', detail: `${req.user.name} created user "${name}"${makeRoot ? ' as a Root user' : ''}`, user: req.user,
  })

  const rows = await query(
    `SELECT u.id, u.name, u.email, u.team, u.sub_team, u.title, u.is_root, u.is_super, u.is_team_lead,
            u.status, u.role_id, r.name AS role_name, u.avatar_color, u.created_at
     FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = :id`,
    { id }
  )

  const { html, text } = newAccountEmail({ name, email, tempPassword, loginUrl: `${APP_URL}/#/login` })
  const { sent: emailSent } = await sendMail({
    to: email,
    subject: 'Your TapMind CRM account',
    html,
    text,
  }).catch(() => ({ sent: false }))

  res.status(201).json({ user: rows[0], tempPassword, emailSent })
})

export const updateUser = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'edit')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM users WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'User not found.' })
  const current = existing[0]
  const b = req.body || {}

  const name = String(b.name ?? current.name).trim()
  if (!name) return res.status(400).json({ error: 'Name is required.' })

  let email = current.email
  if (b.email) {
    email = String(b.email).trim().toLowerCase()
    const clash = await query(
      'SELECT id FROM users WHERE LOWER(email) = :email AND id <> :id LIMIT 1',
      { email, id }
    )
    if (clash.length) return res.status(409).json({ error: 'A user with this email already exists.' })
  }

  let roleId = current.role_id
  if (b.roleId) {
    const role = await query('SELECT id FROM roles WHERE id = :id LIMIT 1', { id: b.roleId })
    if (!role.length) return res.status(400).json({ error: 'Selected role does not exist.' })
    roleId = b.roleId
  }

  if (current.is_super && !req.user.isSuper) {
    return res.status(403).json({ error: 'Only the Super User can modify this account.' })
  }

  let isRoot = !!current.is_root
  if (b.isRoot !== undefined && req.user.isSuper && !current.is_super) {
    isRoot = !!b.isRoot
  }
  const status = isRoot ? 'Active' : (b.status === 'Inactive' ? 'Inactive' : 'Active')
  const team = b.team ?? current.team
  const title = b.title ?? current.title

  let passwordHash = current.password_hash
  let mustReset = !!current.must_reset_password
  if (b.password) {
    const policyError = passwordPolicyError(b.password)
    if (policyError) return res.status(400).json({ error: policyError })
    passwordHash = await bcrypt.hash(b.password, 10)
    mustReset = true
  }

  await query(
    `UPDATE users SET name = :name, email = :email, password_hash = :passwordHash,
      role_id = :roleId, team = :team, title = :title, status = :status, is_root = :isRoot,
      must_reset_password = :mustReset,
      active_session_id = IF(:status = 'Inactive', NULL, active_session_id),
      updated_at = NOW()
     WHERE id = :id`,
    { id, name, email, passwordHash, roleId, team, title, status, isRoot: isRoot ? 1 : 0, mustReset: mustReset ? 1 : 0 }
  )

  await logActivity({
    module: 'Access', recordId: id, recordLabel: name,
    action: 'updated', detail: `${req.user.name} updated user "${name}"`, user: req.user,
  })

  const rows = await query(
    `SELECT u.id, u.name, u.email, u.team, u.sub_team, u.title, u.is_root, u.is_super, u.is_team_lead,
            u.status, u.role_id, r.name AS role_name, u.avatar_color, u.created_at
     FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = :id`,
    { id }
  )
  res.json({ user: rows[0] })
})

export const deleteUser = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'delete')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM users WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'User not found.' })
  const current = existing[0]
  if (current.is_super) return res.status(400).json({ error: 'The Super User cannot be deleted.' })
  if (current.is_root && !req.user.isSuper) return res.status(403).json({ error: 'Only the Super User can delete a Root user.' })
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' })

  await query('DELETE FROM users WHERE id = :id', { id })
  await logActivity({
    module: 'Access', recordId: id, recordLabel: current.name,
    action: 'deleted', detail: `${req.user.name} deleted user "${current.name}"`, user: req.user,
  })
  res.json({ ok: true, message: `User "${current.name}" deleted.` })
})

/**
 * Generates a password-reset link for a user. No email/SMTP is configured in
 * this project, so the link is returned to the admin to copy and share
 * manually rather than being sent automatically.
 */
export const sendResetLink = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'edit')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM users WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'User not found.' })
  const user = rows[0]

  const token = generateResetToken()
  await query(
    `UPDATE users SET reset_token = :token, reset_token_expires = DATE_ADD(NOW(), INTERVAL 24 HOUR) WHERE id = :id`,
    { id, token }
  )
  await logActivity({
    module: 'Access', recordId: id, recordLabel: user.name,
    action: 'updated', detail: `${req.user.name} generated a password reset link for "${user.name}"`, user: req.user,
  })

  const resetUrl = `${APP_URL}/#/reset-password?token=${token}`
  const { html, text } = resetLinkEmail({ name: user.name, resetUrl, requestedByAdmin: true })
  const { sent: emailSent } = await sendMail({
    to: user.email,
    subject: 'Reset your TapMind CRM password',
    html,
    text,
  }).catch(() => ({ sent: false }))

  res.json({
    ok: true,
    token,
    email: user.email,
    emailSent,
    message: emailSent
      ? `Reset link emailed to ${user.email}.`
      : `Reset link generated for ${user.email}. No email service is configured — copy and share this link manually.`,
  })
})
