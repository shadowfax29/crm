import { STORAGE_KEYS, listAll, getById, create, update, remove } from '../utils/storage'
import { genId } from '../utils/id'
import { nowIso } from '../utils/date'
import { logActivity } from './activityService'
import { roleService } from './roleService'

const key = STORAGE_KEYS.userDirectory

const AVATARS = ['#e85417', '#e0663b', '#0ea472', '#8b5cf6', '#d97757', '#0ea5e9', '#f59e0b']

export const userService = {
  list: () => listAll(key),
  listByTeam: (team) => listAll(key).filter((u) => u.status === 'Active' && u.team === team),
  get: (id) => (id ? getById(key, id) : null),
  findByEmail: (email) => listAll(key).find((u) => u.email.toLowerCase() === String(email || '').toLowerCase()) || null,
  create: (data, actor) => {
    const name = String(data.name || '').trim()
    const email = String(data.email || '').trim().toLowerCase()
    const password = String(data.password || '')
    if (!name) throw new Error('Name is required.')
    if (!email) throw new Error('Email is required.')
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.')
    if (!data.roleId) throw new Error('A role must be assigned.')
    if (!roleService.get(data.roleId)) throw new Error('Selected role does not exist.')
    if (userService.findByEmail(email)) throw new Error('A user with this email already exists.')
    const record = {
      id: genId('USR'),
      name,
      email,
      password,
      roleId: data.roleId,
      team: data.team || '',
      title: data.title || '',
      isRoot: false,
      status: data.status || 'Active',
      avatarColor: data.avatarColor || AVATARS[Math.floor(Math.random() * AVATARS.length)],
      createdAt: nowIso(),
      updatedAt: nowIso(),
      createdBy: actor?.name || 'System',
      updatedBy: actor?.name || 'System',
    }
    create(key, record)
    logActivity({
      module: 'Access', recordId: record.id, recordLabel: record.name,
      action: 'created', detail: `User "${record.name}" created`, actor: actor?.name || 'System',
    })
    return record
  },
  update: (id, patch, actor) => {
    const current = getById(key, id)
    if (!current) return null
    if (current.isRoot) {
      patch = { ...patch, isRoot: true, status: 'Active' }
    }
    if (patch.email) {
      const email = String(patch.email).trim().toLowerCase()
      const clash = listAll(key).some((u) => u.id !== id && u.email.toLowerCase() === email)
      if (clash) throw new Error('A user with this email already exists.')
      patch.email = email
    }
    if (patch.roleId && !roleService.get(patch.roleId)) throw new Error('Selected role does not exist.')
    if (patch.password === '') {
      const { password: _p, ...rest } = patch
      patch = rest
    }
    const updated = update(key, id, { ...patch, updatedAt: nowIso(), updatedBy: actor?.name || 'System' })
    if (updated) {
      logActivity({
        module: 'Access', recordId: id, recordLabel: updated.name,
        action: 'updated', detail: `User "${updated.name}" updated`, actor: actor?.name || 'System',
      })
    }
    return updated
  },
  remove: (id, actor) => {
    const current = getById(key, id)
    if (!current) return false
    if (current.isRoot) throw new Error('The Root user cannot be deleted.')
    const ok = remove(key, id)
    if (ok) {
      logActivity({
        module: 'Access', recordId: id, recordLabel: current.name,
        action: 'deleted', detail: `User "${current.name}" deleted`, actor: actor?.name || 'System',
      })
    }
    return ok
  },
}
