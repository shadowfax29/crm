import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Columns3, Check } from 'lucide-react'

/**
 * Column picker — main columns always on; optional columns toggled by user.
 * Persist selection per storageKey in localStorage.
 */
export function useColumnVisibility(storageKey, allColumns) {
  const mainKeys = useMemo(() => allColumns.filter((c) => c.main !== false).map((c) => c.key), [allColumns])
  const optionalKeys = useMemo(() => allColumns.filter((c) => c.main === false).map((c) => c.key), [allColumns])

  const [extra, setExtra] = useState(() => {
    try {
      const raw = localStorage.getItem(`crm_cols_${storageKey}`)
      if (raw) return JSON.parse(raw)
    } catch { /* ignore */ }
    return []
  })

  useEffect(() => {
    try {
      localStorage.setItem(`crm_cols_${storageKey}`, JSON.stringify(extra))
    } catch { /* ignore */ }
  }, [storageKey, extra])

  const toggle = (key) => {
    setExtra((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  const selectAll = () => setExtra([...optionalKeys])
  const clearAll = () => setExtra([])

  const visibleColumns = useMemo(() => {
    const allowed = new Set([...mainKeys, ...extra])
    return allColumns.filter((c) => allowed.has(c.key) || c.key === 'actions')
  }, [allColumns, mainKeys, extra])

  return { visibleColumns, optionalKeys, extra, toggle, selectAll, clearAll, allColumns }
}

export default function ColumnPicker({ allColumns, extra, toggle, selectAll, clearAll }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const optional = allColumns.filter((c) => c.main === false)
  const allSelected = optional.length > 0 && optional.every((c) => extra.includes(c.key))

  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  if (!optional.length) return null

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 items-center gap-1.5 border border-ink-300 dark:border-white/10 bg-transparent px-3.5 text-xs font-bold uppercase tracking-wide text-ink-700 dark:text-ink-200 transition-colors focus-ring hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400"
      >
        <Columns3 size={15} className="text-brand-500" />
        Columns
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-72 overflow-hidden border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 py-2 shadow-pop">
          <div className="flex items-center justify-between gap-2 border-b border-ink-100 dark:border-white/10 px-3 pb-2">
            <p className="font-secondary text-[10.5px] font-semibold uppercase tracking-[0.2em] text-ink-400">Extra columns</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAll}
                className="text-[11px] font-semibold text-brand-600 hover:underline"
              >
                Select all
              </button>
              <span className="text-ink-300">·</span>
              <button
                type="button"
                onClick={clearAll}
                className="text-[11px] font-semibold text-ink-500 hover:underline"
              >
                Clear
              </button>
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 border-b border-ink-100 dark:border-white/10 px-3 py-2.5 text-sm font-medium text-ink-800 dark:text-white hover:bg-brand-50/50 dark:hover:bg-white/5">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => (allSelected ? clearAll() : selectAll())}
              className="h-3.5 w-3.5 rounded border-ink-300 dark:border-white/10 text-brand-600 focus:ring-brand-500"
            />
            Select all columns
          </label>
          <div className="max-h-64 overflow-y-auto">
            {optional.map((col) => {
              const on = extra.includes(col.key)
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => toggle(col.key)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${
                    on ? 'bg-brand-50 text-brand-700 dark:bg-transparent dark:text-brand-400' : 'text-ink-700 dark:text-white hover:bg-brand-50/70 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${on ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-300 dark:border-white/10'}`}>
                      {on && <Check size={10} strokeWidth={3} />}
                    </span>
                    {col.header}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
