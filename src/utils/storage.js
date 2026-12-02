// Generic localStorage-backed repository layer.
//
// This is the ONLY place in the app that talks to localStorage directly.
// Every module service (leadService, dealService, ...) is built on top of
// this file. When we later move to Supabase, only this file (and each
// service's method bodies) needs to change from synchronous localStorage
// calls to `await fetch(...)` / supabase-js calls — the module UI code
// never touches storage directly, so it will not need to change.

const readAll = (key) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : []
  } catch (err) {
    console.error(`[storage] failed to read "${key}"`, err)
    return []
  }
}

const writeAll = (key, records) => {
  try {
    localStorage.setItem(key, JSON.stringify(records))
  } catch (err) {
    console.error(`[storage] failed to write "${key}"`, err)
  }
}

export const isSeeded = (key) => localStorage.getItem(key) !== null

export const seedIfEmpty = (key, seedRecords) => {
  if (!isSeeded(key)) writeAll(key, seedRecords)
}

export const listAll = (key) => readAll(key)

export const replaceAll = (key, records) => writeAll(key, records)

export const getById = (key, id) => readAll(key).find((r) => r.id === id) || null

export const create = (key, record) => {
  const all = readAll(key)
  all.unshift(record)
  writeAll(key, all)
  return record
}

export const update = (key, id, patch) => {
  const all = readAll(key)
  const idx = all.findIndex((r) => r.id === id)
  if (idx === -1) return null
  all[idx] = { ...all[idx], ...patch }
  writeAll(key, all)
  return all[idx]
}

export const remove = (key, id) => {
  const all = readAll(key)
  const next = all.filter((r) => r.id !== id)
  writeAll(key, next)
  return next.length !== all.length
}

export const resetKey = (key, seedRecords) => {
  writeAll(key, seedRecords)
}

export const STORAGE_KEYS = {
  users: 'crm_current_user',
  userDirectory: 'crm_users',
  roles: 'crm_roles',
  leads: 'crm_leads',
  contacts: 'crm_contacts',
  accounts: 'crm_accounts',
  deals: 'crm_deals',
  meetings: 'crm_meetings',
  liveAccounts: 'crm_live_accounts',
  insertionOrders: 'crm_insertion_orders',
  activities: 'crm_activities',
  emailThreads: 'crm_email_threads',
  orgVersion: 'crm_org_version',
  dataVersion: 'crm_data_version',
}
