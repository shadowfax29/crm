import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'

// Matches MultiSelect's portal pattern exactly (same reason: a dropdown
// opening near the bottom of a long wrapped filter grid must never be
// visually cramped by whatever sits right below it) — see MultiSelect.jsx
// for the full explanation.
export const OPERATORS = [
  { value: 'eq', label: 'Equals…' },
  { value: 'ne', label: 'Does Not Equal…' },
  { value: 'gt', label: 'Greater Than…' },
  { value: 'gte', label: 'Greater Than Or Equal To…' },
  { value: 'lt', label: 'Less Than…' },
  { value: 'lte', label: 'Less Than Or Equal To…' },
  { value: 'between', label: 'Between…' },
  { value: 'top10', label: 'Top 10…' },
]

/** Numeric comparison filter for columns a plain value-picker can't
 * meaningfully cover (DAU, MAU, Installs, Rating, etc.) — every uploaded
 * value is technically "an option", but picking from a list of thousands of
 * raw numbers isn't how anyone actually wants to filter "DAU over 50,000".
 * `value` shape: { op, value, value2 } — value2 only used by "between"; "top10"
 * needs no number at all (it always means the 10 highest rows). */
export default function NumericFilter({ label, value, onChange }) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState(null)
  const ref = useRef(null)
  const panelRef = useRef(null)

  const openPanel = () => {
    const rect = ref.current?.getBoundingClientRect()
    if (rect) setCoords({ top: rect.bottom + 4, left: rect.left })
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const onDocClick = (e) => {
      if (ref.current?.contains(e.target)) return
      if (panelRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const reposition = () => {
      const rect = ref.current?.getBoundingClientRect()
      if (rect) setCoords({ top: rect.bottom + 4, left: rect.left })
    }
    document.addEventListener('mousedown', onDocClick)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open])

  const op = value?.op || ''
  const opLabel = OPERATORS.find((o) => o.value === op)?.label
  const summary = !op ? 'All' : op === 'top10' ? 'Top 10' : op === 'between'
    ? `${value.value ?? '…'} – ${value.value2 ?? '…'}`
    : `${opLabel?.replace('…', '')} ${value.value ?? ''}`.trim()

  const setOp = (newOp) => {
    if (newOp === 'top10') { onChange({ op: newOp }); return }
    onChange({ op: newOp, value: value?.value ?? '', value2: value?.value2 ?? '' })
  }
  const setNum = (key) => (e) => onChange({ ...value, [key]: e.target.value })
  const clear = () => onChange(null)

  return (
    <div ref={ref} className="relative w-max min-w-[150px] max-w-full">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPanel())}
        className={`flex h-10 w-full items-center justify-between gap-2 border bg-white dark:bg-ink-900 px-3 text-left text-xs transition-colors ${
          op ? 'border-brand-400 dark:border-brand-500/50' : 'border-ink-300 dark:border-white/10'
        }`}
      >
        <span className="min-w-0 truncate">
          <span className="font-semibold text-ink-500 dark:text-ink-400">{label}: </span>
          <span className={op ? 'font-semibold text-brand-600 dark:text-brand-400' : 'text-ink-700 dark:text-ink-200'}>{summary}</span>
        </span>
        <ChevronDown size={14} className="shrink-0 text-ink-400" />
      </button>
      {open && coords && createPortal(
        <div
          ref={panelRef}
          style={{ position: 'fixed', top: coords.top, left: coords.left }}
          className="z-[200] w-60 overflow-hidden border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 shadow-pop"
        >
          {/* Number input(s) show above the operator list once an operator
              needing a value is picked — matches the requested flow (pick
              operator -> type the number), while staying visible so you can
              fix a typo without reopening the operator list. */}
          {op && op !== 'top10' && (
            <div className="flex items-center gap-1.5 border-b border-ink-100 dark:border-white/10 px-2 py-2">
              <input
                type="number"
                autoFocus
                value={value?.value ?? ''}
                onChange={setNum('value')}
                placeholder="Value"
                className="w-full border border-ink-200 dark:border-white/10 bg-transparent px-2 py-1 text-xs outline-none focus:border-brand-400"
              />
              {op === 'between' && (
                <>
                  <span className="text-ink-400">–</span>
                  <input
                    type="number"
                    value={value?.value2 ?? ''}
                    onChange={setNum('value2')}
                    placeholder="Value"
                    className="w-full border border-ink-200 dark:border-white/10 bg-transparent px-2 py-1 text-xs outline-none focus:border-brand-400"
                  />
                </>
              )}
            </div>
          )}
          <div className="max-h-56 overflow-y-auto p-1">
            {OPERATORS.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => setOp(o.value)}
                className={`block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-ink-50 dark:hover:bg-ink-800 ${op === o.value ? 'font-semibold text-brand-600 dark:text-brand-400' : 'text-ink-700 dark:text-ink-200'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          {op && (
            <div className="border-t border-ink-100 dark:border-white/10 p-1.5">
              <button type="button" onClick={clear} className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400">Clear</button>
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  )
}
