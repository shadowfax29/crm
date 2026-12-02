import { STORAGE_KEYS, listAll, replaceAll } from '../utils/storage'

const DATA_KEYS = [
  STORAGE_KEYS.leads,
  STORAGE_KEYS.contacts,
  STORAGE_KEYS.accounts,
  STORAGE_KEYS.deals,
  STORAGE_KEYS.meetings,
  STORAGE_KEYS.liveAccounts,
  STORAGE_KEYS.insertionOrders,
]

/** Stamp createdById on existing CRM records so owner scoping works after upgrade. */
export function stampCreatedByIds() {
  const users = listAll(STORAGE_KEYS.userDirectory)
  const byName = Object.fromEntries(users.map((u) => [u.name, u.id]))

  DATA_KEYS.forEach((key) => {
    const all = listAll(key)
    let changed = false
    const next = all.map((r) => {
      if (r.createdById) return r
      const id = byName[r.createdBy]
      if (!id) return r
      changed = true
      return {
        ...r,
        createdById: id,
        updatedById: byName[r.updatedBy] || id,
      }
    })
    if (changed) replaceAll(key, next)
  })
}
