import React, { useMemo, useState } from 'react'
import { APP_MODULES, ACTIONS } from '../../constants/modules'

export default function PrivilegeMatrix({ value, onChange, locked = false }) {
  const privileges = value || {}
  const [filter, setFilter] = useState('')

  const modules = useMemo(
    () => APP_MODULES.filter((m) => m.label.toLowerCase().includes(filter.toLowerCase())),
    [filter]
  )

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
            {modules.map((m) => {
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
          </tbody>
        </table>
      </div>
    </div>
  )
}
