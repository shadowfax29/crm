import { STORAGE_KEYS, listAll, getById, create, update, remove } from '../utils/storage'
import { genId } from '../utils/id'
import { nowIso } from '../utils/date'
import { emptyPrivileges } from '../constants/modules'
import { logActivity } from './activityService'

const key = STORAGE_KEYS.roles

export const roleService = {
  list: () => listAll(key),
  get: (id) => (id ? getById(key, id) : null),
  create: (data, actor) => {
    const name = String(data.name || '').trim()
    if (!name) throw new Error('Role name is required.')
    const exists = listAll(key).some((r) => r.name.toLowerCase() === name.toLowerCase())
    if (exists) throw new Error('A role with this name already exists.')
    const record = {
      id: genId('ROLE'),
      name,
      description: data.description || '',
      isSystem: false,
      status: data.status || 'Active',
      privileges: { ...emptyPrivileges(), ...(data.privileges || {}) },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      createdBy: actor?.name || 'System',
      updatedBy: actor?.name || 'System',
    }
    create(key, record)
    logActivity({
      module: 'Access', recordId: record.id, recordLabel: record.name,
      action: 'created', detail: `Role "${record.name}" created`, actor: actor?.name || 'System',
    })
    return record
  },
  update: (id, patch, actor) => {
    const current = getById(key, id)
    if (!current) return null
    if (current.isSystem) {
      patch = { ...patch, name: current.name, isSystem: true, privileges: current.privileges }
    }
    if (patch.name) {
      const name = String(patch.name).trim()
      const clash = listAll(key).some((r) => r.id !== id && r.name.toLowerCase() === name.toLowerCase())
      if (clash) throw new Error('A role with this name already exists.')
      patch.name = name
    }
    const updated = update(key, id, { ...patch, updatedAt: nowIso(), updatedBy: actor?.name || 'System' })
    if (updated) {
      logActivity({
        module: 'Access', recordId: id, recordLabel: updated.name,
        action: 'updated', detail: `Role "${updated.name}" updated`, actor: actor?.name || 'System',
      })
    }
    return updated
  },
  remove: (id, actor) => {
    const current = getById(key, id)
    if (!current) return false
    if (current.isSystem) throw new Error('System roles cannot be deleted.')
    const ok = remove(key, id)
    if (ok) {
      logActivity({
        module: 'Access', recordId: id, recordLabel: current.name,
        action: 'deleted', detail: `Role "${current.name}" deleted`, actor: actor?.name || 'System',
      })
    }
    return ok
  },
}
