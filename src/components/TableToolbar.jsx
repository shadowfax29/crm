import React, { useEffect, useRef } from 'react'
import { Search, X } from 'lucide-react'

/**
 * Sits inside the Card, directly above the Table: a search box scoped to this
 * table's content, with column selection / refresh actions right beside it.
 */
export default function TableToolbar({ search, onSearch, onApply, right }) {
  // Auto-apply exactly when `search` transitions to '' (backspace/clear
  // button), via an effect rather than calling onApply() right inside the
  // onChange/onClick handlers. Those handlers fire synchronously, before
  // React has committed the new `search` state — onApply (`() => load(1)`
  // in the parent) closes over that PREVIOUS render's `search`, so calling
  // it inline re-sends the just-cleared query text instead of "". An effect
  // keyed on `search` only runs after the state update lands, so the
  // `onApply` it calls is the fresh one closing over `search === ''`.
  const prevSearch = useRef(search)
  useEffect(() => {
    if (prevSearch.current !== '' && search === '') onApply?.()
    prevSearch.current = search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 dark:border-white/10 px-4 py-3">
      {onSearch && (
        <div className="relative min-w-[200px] max-w-sm flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 dark:text-ink-500" />
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onApply?.()}
            aria-label="Search this table"
            className="h-10 w-full rounded-xl border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-900 pl-9 pr-8 text-sm transition-colors focus-ring focus:border-brand-500 dark:focus:border-brand-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:text-ink-500 dark:hover:bg-ink-800 dark:hover:text-ink-200"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  )
}
