import React, { useRef } from 'react'
import { Inbox } from 'lucide-react'
import EmptyState from './EmptyState'

// Approximate row/header heights (px) used to size the fixed-height scroll
// window — doesn't need to be pixel-exact, just close enough that ~10 rows
// are visible before the internal scrollbar kicks in.
const HEADER_HEIGHT = 41
const ROW_HEIGHT = 49

export default function Table({
  columns, data, keyField = 'id', onRowClick, emptyTitle = 'No records found', emptyDescription,
  fixedHeight = false, visibleRows = 10,
}) {
  const scrollRef = useRef(null)
  const drag = useRef({ active: false, moved: false, startX: 0, startScrollLeft: 0 })

  if (!data || data.length === 0) {
    return <EmptyState icon={Inbox} title={emptyTitle} description={emptyDescription} />
  }

  // Click-and-drag horizontal panning — with a tall/paginated table the
  // native horizontal scrollbar sits below the last visible row, so reaching
  // it means scrolling the whole page down first. Dragging anywhere on the
  // table body scrolls it directly instead.
  const onMouseDown = (e) => {
    if (e.button !== 0) return
    if (e.target.closest('input, select, textarea, button, a')) return
    const el = scrollRef.current
    if (!el) return
    drag.current = { active: true, moved: false, startX: e.clientX, startScrollLeft: el.scrollLeft }
    const onWindowMove = (ev) => {
      if (!drag.current.active) return
      const dx = ev.clientX - drag.current.startX
      if (Math.abs(dx) > 3) drag.current.moved = true
      el.scrollLeft = drag.current.startScrollLeft - dx
    }
    const onWindowUp = () => {
      drag.current.active = false
      window.removeEventListener('mousemove', onWindowMove)
      window.removeEventListener('mouseup', onWindowUp)
    }
    window.addEventListener('mousemove', onWindowMove)
    window.addEventListener('mouseup', onWindowUp)
  }
  const onRowClickGuarded = (row) => {
    if (drag.current.moved) { drag.current.moved = false; return }
    onRowClick?.(row)
  }

  return (
    <div
      ref={scrollRef}
      className={`overflow-x-auto select-none ${fixedHeight ? 'overflow-y-auto' : ''}`}
      style={{
        cursor: onRowClick === undefined ? undefined : 'grab',
        // Caps the table's own height at ~`visibleRows` rows regardless of
        // how many rows are actually loaded (up to 5000/page) — without this,
        // a large page size makes the table thousands of pixels tall and
        // pushes Pagination far below the fold, forcing a full page scroll
        // just to change page. The table scrolls internally instead;
        // Pagination stays put directly under it.
        maxHeight: fixedHeight ? HEADER_HEIGHT + visibleRows * ROW_HEIGHT : undefined,
      }}
      onMouseDown={onMouseDown}
    >
      <table className="w-full text-left text-sm">
        <thead className={fixedHeight ? 'sticky top-0 z-10' : ''}>
          <tr className={`border-b border-ink-100 dark:border-white/10 ${fixedHeight ? 'bg-ink-100 dark:bg-ink-900' : 'bg-ink-50/60 dark:bg-ink-900/60'}`}>
            {columns.map((col) => (
              <th key={col.key} className="whitespace-nowrap px-5 py-3 font-secondary text-[10.5px] font-semibold uppercase tracking-[0.2em] text-ink-500 dark:text-ink-400">
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100 dark:divide-white/10">
          {data.map((row) => (
            <tr
              key={row[keyField]}
              onClick={() => onRowClickGuarded(row)}
              className={`transition-colors ${onRowClick ? 'cursor-pointer hover:bg-brand-50/40 dark:hover:bg-brand-500/10' : ''}`}
            >
              {columns.map((col) => (
                <td key={col.key} className="whitespace-nowrap px-5 py-3.5 align-middle text-ink-700 dark:text-ink-200">
                  {col.render ? col.render(row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
