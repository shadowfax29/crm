import React from 'react'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'

// 500-5000 added on top of the original 10-100 — at real scale (150k-200k+
// rows once large Master Data uploads land) paging through at 100/page would
// take thousands of clicks; the backend cap in parsePagination() (see
// server/src/utils/pagination.js) was raised to match.
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 500, 1000, 2000, 5000]

export default function Pagination({ page, pageCount, onChange, total, pageSize, onPageSizeChange, estimated = false }) {
  if (!total || total < 1) return null
  const safePageCount = Math.max(1, pageCount || 1)
  const from = (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  const navButtonClass = 'flex h-7 w-7 items-center justify-center rounded-md border border-ink-200 dark:border-white/10 text-ink-500 dark:text-ink-400 hover:bg-ink-50 dark:hover:bg-ink-800 disabled:opacity-40'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 dark:border-white/10 px-5 py-3">
      <div className="flex items-center gap-3">
        <p className="text-xs text-ink-500 dark:text-ink-400">
          Showing <span className="font-medium text-ink-700 dark:text-ink-200">{from}–{to}</span> of <span className="font-medium text-ink-700 dark:text-ink-200">{estimated ? 'many' : total}</span>
        </p>
        {onPageSizeChange && (
          <label className="flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-400">
            Rows per page
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-7 rounded-md border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 px-1.5 text-xs text-ink-700 dark:text-ink-200 focus-ring"
            >
              {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button type="button" title="First page" aria-label="First page" disabled={page <= 1} onClick={() => onChange(1)} className={navButtonClass}>
          <ChevronsLeft size={14} />
        </button>
        <button type="button" title="Previous page" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)} className={navButtonClass}>
          <ChevronLeft size={14} />
        </button>
        <span className="px-2 text-xs font-medium text-ink-600 dark:text-ink-300">{page} / {safePageCount}</span>
        <button type="button" title="Next page" aria-label="Next page" disabled={page >= safePageCount} onClick={() => onChange(page + 1)} className={navButtonClass}>
          <ChevronRight size={14} />
        </button>
        <button type="button" title="Last page" aria-label="Last page" disabled={page >= safePageCount} onClick={() => onChange(safePageCount)} className={navButtonClass}>
          <ChevronsRight size={14} />
        </button>
      </div>
    </div>
  )
}
