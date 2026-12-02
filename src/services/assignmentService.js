import { listAll, update } from '../utils/storage'
import { STORAGE_KEYS } from '../utils/storage'
import { nowIso } from '../utils/date'
import { logActivity } from './activityService'

const KEYS = {
  Lead: STORAGE_KEYS.leads,
  Contact: STORAGE_KEYS.contacts,
  Account: STORAGE_KEYS.accounts,
  Deal: STORAGE_KEYS.deals,
}

export function assignmentPatch(assignee, actor, extra = {}) {
  return {
    assignedToId: assignee.id,
    assignedToName: assignee.name,
    assignedTeam: assignee.team,
    assignedAt: nowIso(),
    assignedBy: actor?.name || '',
    assignedById: actor?.id || '',
    updatedAt: nowIso(),
    updatedBy: actor?.name || '',
    updatedById: actor?.id || '',
    ...extra,
  }
}

function stamp(key, id, patch, actor, moduleName, label, detail) {
  const updated = update(key, id, patch)
  if (updated) {
    logActivity({
      module: moduleName,
      recordId: id,
      recordLabel: label,
      action: 'assigned',
      detail,
      actor: actor?.name,
      actorId: actor?.id,
    })
  }
  return updated
}

export function assignRecord({ moduleName, record, assignee, actor, alsoRelated = false }) {
  const key = KEYS[moduleName]
  if (!key || !record || !assignee) return null

  const extra = {}
  if (moduleName === 'Account') {
    extra.accountOwnerId = assignee.id
    extra.accountOwner = assignee.name
  }
  if (moduleName === 'Deal') {
    extra.dealOwnerId = assignee.id
    extra.dealOwnerName = assignee.name
  }

  const label = record.companyName || record.pocName || record.accountName || record.dealName || record.id
  const detail = `Assigned to ${assignee.name} (${assignee.team}${assignee.title ? ` · ${assignee.title}` : ''})`
  const updated = stamp(key, record.id, assignmentPatch(assignee, actor, extra), actor, moduleName, label, detail)

  if (alsoRelated && moduleName === 'Lead') {
    listAll(STORAGE_KEYS.contacts).filter((c) => c.leadId === record.id).forEach((c) => {
      stamp(STORAGE_KEYS.contacts, c.id, assignmentPatch(assignee, actor), actor, 'Contact', c.pocName, `Assigned with lead to ${assignee.name}`)
    })
  }
  if (alsoRelated && moduleName === 'Account') {
    listAll(STORAGE_KEYS.contacts).filter((c) => c.accountId === record.id).forEach((c) => {
      stamp(STORAGE_KEYS.contacts, c.id, assignmentPatch(assignee, actor), actor, 'Contact', c.pocName, `Assigned with account to ${assignee.name}`)
    })
    listAll(STORAGE_KEYS.deals).filter((d) => d.accountId === record.id).forEach((d) => {
      stamp(
        STORAGE_KEYS.deals,
        d.id,
        assignmentPatch(assignee, actor, { dealOwnerId: assignee.id, dealOwnerName: assignee.name }),
        actor,
        'Deal',
        d.dealName,
        `Assigned with account to ${assignee.name}`,
      )
    })
  }

  return updated
}
