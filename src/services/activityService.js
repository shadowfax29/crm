import { STORAGE_KEYS, listAll, create } from '../utils/storage'
import { genId } from '../utils/id'
import { nowIso } from '../utils/date'
import { getSessionUser, scopedActivities } from '../utils/scope'

const KEY = STORAGE_KEYS.activities

export const logActivity = ({ module, recordId, recordLabel, action, detail, actor, actorId }) => {
  const user = getSessionUser()
  return create(KEY, {
    id: genId('ACT'),
    module,
    recordId,
    recordLabel,
    action,
    detail,
    actor: actor || user?.name || 'System',
    actorId: actorId || user?.id || '',
    createdAt: nowIso(),
  })
}

export const listActivitiesFor = (module, recordId) =>
  listAll(KEY)
    .filter((a) => a.module === module && a.recordId === recordId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))

export const listRecentActivities = (limit = 8) =>
  scopedActivities(listAll(KEY))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, limit)
