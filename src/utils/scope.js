import { STORAGE_KEYS } from './storage'
import { TEAM_WIDE_MODULES } from '../constants/teams'

export function getSessionUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.users)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function isRootUser(user = getSessionUser()) {
  return !!user?.isRoot
}

export function canAccessRecord(record, user = getSessionUser(), moduleName) {
  if (!user || !record) return false
  if (user.isRoot) return true
  if (moduleName && TEAM_WIDE_MODULES[user.team]?.includes(moduleName)) return true
  if (record.createdById && record.createdById === user.id) return true
  if (!record.createdById && record.createdBy && record.createdBy === user.name) return true
  if (record.assignedToId && record.assignedToId === user.id) return true
  if (record.accountOwnerId && record.accountOwnerId === user.id) return true
  if (record.dealOwnerId && record.dealOwnerId === user.id) return true
  return false
}

/** @deprecated use canAccessRecord */
export function ownsRecord(record, user = getSessionUser(), moduleName) {
  return canAccessRecord(record, user, moduleName)
}

export function canMutateRecord(record, user = getSessionUser(), moduleName) {
  return canAccessRecord(record, user, moduleName)
}

export function scopedRecords(records, user = getSessionUser(), moduleName) {
  if (!user) return []
  if (user.isRoot) return records
  return records.filter((r) => canAccessRecord(r, user, moduleName))
}

export function scopedActivities(records, user = getSessionUser()) {
  if (!user) return []
  if (user.isRoot) return records
  if (user.team === 'BD') {
    return records.filter((a) => ['Lead', 'Contact', 'Meeting'].includes(a.module) || a.actorId === user.id || a.actor === user.name)
  }
  return records.filter((a) => a.actorId === user.id || (!a.actorId && a.actor === user.name))
}
