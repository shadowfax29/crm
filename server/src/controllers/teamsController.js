import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'

// Teams are a governance layer over the team NAME string already used
// everywhere (users.team, roles.team, and dozens of `team === 'SD'`-style
// checks) — this table doesn't replace those, it just lets Access Management
// see/add/retire which names are valid, same relationship Roles has to
// privilege checks.

export const listTeams = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const rows = await query('SELECT * FROM teams ORDER BY name')
  res.json({ data: rows })
})

export const createTeam = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'create') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  const name = String(b.name || '').trim()
  if (!name) return res.status(400).json({ error: 'Team name is required.' })

  const clash = await query('SELECT id FROM teams WHERE LOWER(name) = LOWER(:name) LIMIT 1', { name })
  if (clash.length) return res.status(409).json({ error: 'A team with this name already exists.' })

  const id = newId('TEAM')
  await query(
    `INSERT INTO teams (id, name, description, status) VALUES (:id, :name, :description, :status)`,
    { id, name, description: b.description || null, status: b.status === 'Inactive' ? 'Inactive' : 'Active' }
  )
  await logActivity({
    module: 'Access', recordId: id, recordLabel: name,
    action: 'created', detail: `${req.user.name} created team "${name}"`, user: req.user,
  })
  const rows = await query('SELECT * FROM teams WHERE id = :id', { id })
  res.status(201).json({ team: rows[0] })
})

export const updateTeam = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM teams WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Team not found.' })
  const current = existing[0]
  const b = req.body || {}

  const name = String(b.name ?? current.name).trim()
  if (!name) return res.status(400).json({ error: 'Team name is required.' })
  const clash = await query('SELECT id FROM teams WHERE LOWER(name) = LOWER(:name) AND id <> :id LIMIT 1', { name, id })
  if (clash.length) return res.status(409).json({ error: 'A team with this name already exists.' })

  const description = b.description ?? current.description
  const status = b.status === 'Inactive' ? 'Inactive' : 'Active'

  // If the team is renamed, every role/user record referencing the old name
  // by that plain string needs to follow — otherwise they'd silently point
  // at a team name that no longer exists in this table.
  if (name !== current.name) {
    await query('UPDATE roles SET team = :name WHERE team = :oldName', { name, oldName: current.name })
    await query('UPDATE users SET team = :name WHERE team = :oldName', { name, oldName: current.name })
  }

  await query(
    `UPDATE teams SET name = :name, description = :description, status = :status, updated_at = NOW() WHERE id = :id`,
    { id, name, description, status }
  )
  await logActivity({
    module: 'Access', recordId: id, recordLabel: name,
    action: 'updated', detail: `${req.user.name} updated team "${name}"`, user: req.user,
  })
  const rows = await query('SELECT * FROM teams WHERE id = :id', { id })
  res.json({ team: rows[0] })
})

export const deleteTeam = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'delete') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM teams WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Team not found.' })
  const team = rows[0]

  const [userCount] = await query('SELECT COUNT(*) AS c FROM users WHERE team = :name', { name: team.name })
  const [roleCount] = await query('SELECT COUNT(*) AS c FROM roles WHERE team = :name', { name: team.name })
  if (Number(userCount.c) > 0 || Number(roleCount.c) > 0) {
    return res.status(409).json({ error: 'This team still has users or roles assigned — reassign them first.' })
  }

  await query('DELETE FROM teams WHERE id = :id', { id })
  await logActivity({
    module: 'Access', recordId: id, recordLabel: team.name,
    action: 'deleted', detail: `${req.user.name} deleted team "${team.name}"`, user: req.user,
  })
  res.json({ ok: true, message: `Team "${team.name}" deleted.` })
})
