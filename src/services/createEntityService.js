import { listAll, getById, create, update, remove } from '../utils/storage'
import { logActivity } from './activityService'
import { nowIso } from '../utils/date'
import { getSessionUser, canAccessRecord, canMutateRecord, scopedRecords } from '../utils/scope'

export function createEntityService({ key, moduleName, idPrefix, genId, labelOf }) {
  return {
    list: () => scopedRecords(listAll(key), getSessionUser(), moduleName),
    get: (id) => {
      const record = getById(key, id)
      return canAccessRecord(record, getSessionUser(), moduleName) ? record : null
    },
    create: (data, actor) => {
      const user = actor || getSessionUser()
      const record = {
        id: genId(idPrefix),
        ...data,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        createdBy: user?.name || 'System',
        createdById: user?.id || '',
        updatedBy: user?.name || 'System',
        updatedById: user?.id || '',
      }
      if (!record.assignedToId && user?.id && user.team !== 'BD') {
        record.assignedToId = user.id
        record.assignedToName = user.name
        record.assignedTeam = user.team
      }
      if (moduleName === 'Account' && !record.accountOwnerId && user?.id) {
        record.accountOwnerId = user.id
        record.accountOwner = record.accountOwner || user.name
      }
      if (moduleName === 'Deal' && !record.dealOwnerId && user?.id) {
        record.dealOwnerId = user.id
        record.dealOwnerName = record.dealOwnerName || user.name
      }
      create(key, record)
      logActivity({
        module: moduleName,
        recordId: record.id,
        recordLabel: labelOf(record),
        action: 'created',
        detail: `${moduleName} created`,
        actor: user?.name || 'System',
        actorId: user?.id || '',
      })
      return record
    },
    update: (id, patch, actor, detail) => {
      const user = actor || getSessionUser()
      const current = getById(key, id)
      if (!canMutateRecord(current, user, moduleName)) return null
      const { createdById: _cId, createdBy: _cBy, createdAt: _cAt, ...safePatch } = patch
      const updated = update(key, id, {
        ...safePatch,
        updatedAt: nowIso(),
        updatedBy: user?.name || 'System',
        updatedById: user?.id || '',
      })
      if (updated) {
        logActivity({
          module: moduleName,
          recordId: id,
          recordLabel: labelOf(updated),
          action: 'updated',
          detail: detail || `${moduleName} updated`,
          actor: user?.name || 'System',
          actorId: user?.id || '',
        })
      }
      return updated
    },
    remove: (id, actor, label) => {
      const user = actor || getSessionUser()
      const current = getById(key, id)
      if (!canMutateRecord(current, user, moduleName)) return false
      const ok = remove(key, id)
      if (ok) {
        logActivity({
          module: moduleName,
          recordId: id,
          recordLabel: label || id,
          action: 'deleted',
          detail: `${moduleName} deleted`,
          actor: user?.name || 'System',
          actorId: user?.id || '',
        })
      }
      return ok
    },
  }
}
