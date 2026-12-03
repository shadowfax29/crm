import React, { useMemo, useState } from 'react'
import { APP_MODULES, ACTIONS } from '../../constants/modules'

const TKT_KEYS = APP_MODULES.filter((m) => m.group === 'ticketing').map((m) => m.key)
const NON_TKT = APP_MODULES.filter((m) => m.group !== 'ticketing')

// Mirrors the PERM_MODULES in SettingsRoles — keep in sync
const TKT_MODULES = [
  { key: 'tkt_new',        label: 'New Ticket',         desc: "The 'New ticket' button: raise a ticket",                              actions: ['view', 'create'] },
  { key: 'tkt_my',         label: 'Raised by me',       desc: 'Open the tickets you raised, reply and reopen',                       actions: ['view', 'create', 'edit'] },
  { key: 'tkt_inbox',      label: 'Tickets',            desc: 'Ticket lists of your teams; Edit lets you assign, reply, change status', actions: ['view', 'edit'] },
  { key: 'tkt_report',     label: 'Ticket Report',      desc: 'The Report page: totals, averages and breakdowns',                    actions: ['view'] },
  { key: 'tkt_teams',      label: 'Teams',              desc: 'Create teams, choose their lead and members',                         actions: ['view', 'edit'] },
  { key: 'tkt_categories', label: 'Ticket categories',  desc: 'Create and manage ticket categories and types',                       actions: ['view', 'edit'] },
]

export default function PrivilegeMatrix({ value, onChange, locked = false }) {
  const privileges = value || {}
  const [filter, setFilter] = useState('')

  const rows = useMemo(() => {
    const q = filter.toLowerCase()
    const base = NON_TKT.filter((m) => m.label.toLowerCase().includes(q))
    const tktMatch = !q || 'ticketing'.includes(q)
    return { base, showTkt: tktMatch }
  }, [filter])

  const setCell = (moduleKey, action, checked) => {
    if (locked) return
    const current = { view: false, create: false, edit: false, delete: false, ...(privileges[moduleKey] || {}) }
    if (action === 'view' && !checked) {
      onChange({ ...privileges, [moduleKey]: { view: false, create: false, edit: false, delete: false } })
      return
    }
    const next = { ...current, [action]: checked }
    if (checked && action !== 'view') next.view = true
    onChange({ ...privileges, [moduleKey]: next })
  }

  const setRow = (moduleKey, checked) => {
    if (locked) return
    const mod = APP_MODULES.find((m) => m.key === moduleKey)
    if (!mod?.crud) {
      onChange({ ...privileges, [moduleKey]: { view: checked, create: false, edit: false, delete: false } })
      return
    }
    onChange({
      ...privileges,
      [moduleKey]: { view: checked, create: checked, edit: checked, delete: checked },
    })
  }

  const setColumn = (action, checked) => {
    if (locked) return
    const next = { ...privileges }
    APP_MODULES.forEach((m) => {
      if (!m.crud && action !== 'view') return
      const current = { view: false, create: false, edit: false, delete: false, ...(next[m.key] || {}) }
      if (action === 'view' && !checked) {
        next[m.key] = { view: false, create: false, edit: false, delete: false }
        return
      }
      current[action] = checked
      if (checked && action !== 'view') current.view = true
      next[m.key] = current
    })
    onChange(next)
  }

  const tktOn = TKT_KEYS.some((k) => privileges[k]?.view)

  const toggleTktAccess = (checked) => {
    if (locked) return
    const next = { ...privileges }
    TKT_KEYS.forEach((k) => { next[k] = { view: false, create: false, edit: false, delete: false } })
    if (checked) next['tkt_new'] = { view: true, create: false, edit: false, delete: false }
    onChange(next)
  }

  const setTktCell = (key, action, checked) => {
    if (locked) return
    const current = { view: false, create: false, edit: false, delete: false, ...(privileges[key] || {}) }
    if (action === 'view' && !checked) {
      const next = { ...privileges }
      next[key] = { view: false, create: false, edit: false, delete: false }
      onChange(next)
      return
    }
    const updated = { ...current, [action]: checked }
    if (checked && action !== 'view') updated.view = true
    onChange({ ...privileges, [key]: updated })
  }

  const setTktRow = (key, mod, checked) => {
    if (locked) return
    const val = { view: false, create: false, edit: false, delete: false }
    if (checked) mod.actions.forEach((a) => { val[a] = true })
    onChange({ ...privileges, [key]: val })
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter modules…"
          className="input-base w-56 py-1.5 text-sm"
        />
        {locked && <p className="text-xs font-medium text-ink-400">System role privileges are locked.</p>}
      </div>
      <div className="overflow-hidden rounded-xl border border-ink-100 dark:border-white/10">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-ink-100 dark:border-white/10 bg-ink-50/70 dark:bg-ink-950/50">
              <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-ink-500">Module</th>
              {ACTIONS.map((a) => (
                <th key={a.key} className="px-3 py-2.5 text-center text-xs font-semibold uppercase tracking-wide text-ink-500">
                  <button type="button" disabled={locked} onClick={() => setColumn(a.key, true)} className="hover:text-brand-600 disabled:cursor-default">
                    {a.label}
                  </button>
                </th>
              ))}
              <th className="px-3 py-2.5 text-center text-xs font-semibold uppercase tracking-wide text-ink-500">All</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100 dark:divide-white/10">
            {rows.base.map((m) => {
              const row = privileges[m.key] || {}
              const allOn = m.crud ? ACTIONS.every((a) => row[a.key]) : !!row.view
              return (
                <tr key={m.key} className="hover:bg-ink-50/50 dark:hover:bg-ink-800/40">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink-800 dark:text-ink-100">{m.label}</p>
                    <p className="text-[11px] text-ink-400">{m.group === 'admin' ? 'Admin' : 'Workspace'}</p>
                  </td>
                  {ACTIONS.map((a) => {
                    const disabled = locked || (!m.crud && a.key !== 'view')
                    return (
                      <td key={a.key} className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={!!row[a.key] && !disabled}
                          onChange={(e) => setCell(m.key, a.key, e.target.checked)}
                          className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus:ring-brand-500 disabled:opacity-30"
                        />
                      </td>
                    )
                  })}
                  <td className="px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={allOn}
                      onChange={(e) => setRow(m.key, e.target.checked)}
                      className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus:ring-brand-500 disabled:opacity-30"
                    />
                  </td>
                </tr>
              )
            })}
            {rows.showTkt && (
              <>
                <tr className="bg-ink-50/60 dark:bg-ink-900/60 border-t border-ink-100 dark:border-white/10">
                  <td colSpan={ACTIONS.length + 2} className="px-4 py-2">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none w-fit">
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={tktOn}
                        onChange={(e) => toggleTktAccess(e.target.checked)}
                        className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus:ring-brand-500 disabled:opacity-30"
                      />
                      <span className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400">Ticketing</span>
                    </label>
                  </td>
                </tr>
                {tktOn && TKT_MODULES.map((mod) => {
                  const row = privileges[mod.key] || {}
                  const allOn = mod.actions.every((a) => row[a])
                  return (
                    <tr key={mod.key} className="hover:bg-ink-50/50 dark:hover:bg-ink-800/40">
                      <td className="pl-9 pr-4 py-2.5">
                        <p className="font-medium text-ink-800 dark:text-ink-100">{mod.label}</p>
                        <p className="text-[11px] text-ink-400">{mod.desc}</p>
                      </td>
                      {ACTIONS.map((a) => {
                        const applicable = mod.actions.includes(a.key)
                        return (
                          <td key={a.key} className="px-3 py-2.5 text-center">
                            {applicable ? (
                              <input
                                type="checkbox"
                                disabled={locked}
                                checked={!!row[a.key]}
                                onChange={(e) => setTktCell(mod.key, a.key, e.target.checked)}
                                className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus:ring-brand-500 disabled:opacity-30"
                              />
                            ) : (
                              <span className="text-ink-200 dark:text-ink-700 text-xs">—</span>
                            )}
                          </td>
                        )
                      })}
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          disabled={locked}
                          checked={allOn}
                          onChange={(e) => setTktRow(mod.key, mod, e.target.checked)}
                          className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus:ring-brand-500 disabled:opacity-30"
                        />
                      </td>
                    </tr>
                  )
                })}
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
