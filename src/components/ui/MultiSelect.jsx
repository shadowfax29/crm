import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search } from 'lucide-react'

/** Checkbox-driven multi-value picker — replaces a single-value <Select> for
 * filters that need to match more than one value at once (e.g. GAM Partner:
 * AdMob + MoPub in one filter, not two separate searches). Nothing is
 * selected by default; an empty selection means "no restriction on this
 * field", same as the old single-select's blank "All X" option.
 *
 * The open panel renders through a portal into document.body with
 * `position: fixed` coordinates computed from the trigger button, instead of
 * a plain `position: absolute` child — pages with many filters wrapped
 * across several rows (Master Data's 26) otherwise get a dropdown opening
 * near the bottom row that visually crowds/overlaps whatever sits right
 * below the filter bar (the table toolbar), since an absolutely-positioned
 * child is still constrained to flow right after its trigger in that tight
 * space. Portaling it frees it from that layout entirely. */
export default function MultiSelect({ label, value = [], options = [], onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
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
    // Keep the panel glued to its trigger if the page scrolls/resizes while
    // open, rather than leaving it stranded at its original coordinates.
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

  const normOptions = options.map((o) => (typeof o === 'object' && o !== null ? o : { value: o, label: String(o) }))
  const filtered = query
    ? normOptions.filter((o) => String(o.label).toLowerCase().includes(query.toLowerCase()))
    : normOptions

  const toggle = (v) => {
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])
  }

  const selectedLabel = value.length === 1
    ? (normOptions.find((o) => o.value === value[0])?.label ?? value[0])
    : null

  const summary = value.length === 0 ? 'All' : value.length === 1 ? selectedLabel : `${value.length} selected`

  return (
    <div ref={ref} className="relative w-max min-w-[150px] max-w-full">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPanel())}
        className={`flex h-10 w-full items-center justify-between gap-2 border bg-white dark:bg-ink-900 px-3 text-left text-xs transition-colors ${
          value.length > 0 ? 'border-brand-400 dark:border-brand-500/50' : 'border-ink-300 dark:border-white/10'
        }`}
      >
        <span className="min-w-0 truncate">
          <span className="font-semibold text-ink-500 dark:text-ink-400">{label}: </span>
          <span className={value.length > 0 ? 'font-semibold text-brand-600 dark:text-brand-400' : 'text-ink-700 dark:text-ink-200'}>{summary}</span>
        </span>
        <ChevronDown size={14} className="shrink-0 text-ink-400" />
      </button>
      {open && coords && createPortal(
        <div
          ref={panelRef}
          style={{ position: 'fixed', top: coords.top, left: coords.left }}
          className="z-[200] w-64 overflow-hidden border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 shadow-pop"
        >
          {normOptions.length > 7 && (
            <div className="flex items-center gap-1.5 border-b border-ink-100 dark:border-white/10 px-2 py-1.5">
              <Search size={12} className="shrink-0 text-ink-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${label}…`}
                className="w-full bg-transparent text-xs outline-none placeholder:text-ink-400"
              />
            </div>
          )}
          <div className="max-h-56 overflow-y-auto p-1">
            {filtered.length === 0 && <p className="px-2 py-2 text-xs text-ink-400">No options</p>}
            {filtered.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-ink-50 dark:hover:bg-ink-800">
                <input
                  type="checkbox"
                  checked={value.includes(o.value)}
                  onChange={() => toggle(o.value)}
                  className="h-3.5 w-3.5 shrink-0 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring"
                />
                <span className="truncate text-ink-700 dark:text-ink-200">{o.label}</span>
              </label>
            ))}
          </div>
          {value.length > 0 && (
            <div className="border-t border-ink-100 dark:border-white/10 p-1.5">
              <button type="button" onClick={() => onChange([])} className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400">
                Clear ({value.length})
              </button>
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  )
}
