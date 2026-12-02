import React, { useRef } from 'react'
import { Inbox } from 'lucide-react'
import EmptyState from './EmptyState'

// Up to this many rows the table simply grows with its content (10 → 20 →
// 50 → 100 rows) and the page scrolls normally — no box-in-a-box scrolling.
// Only the very large page sizes (500 / 1000 / 2000 / 5000) get an internal
// scroll window, sized to the screen, so Pagination isn't thousands of
// pixels down the page.
const GROW_UP_TO_ROWS = 100
export default function Table({
  columns, data, keyField = 'id', onRowClick, emptyTitle = 'No records found', emptyDescription,
  // fixedHeight/visibleRows: kept for existing callers; the window now only
  // applies past GROW_UP_TO_ROWS rows.
  fixedHeight = false, visibleRows = 10, // eslint-disable-line no-unused-vars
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
  const scrollInside = data.length > GROW_UP_TO_ROWS

  const onRowClickGuarded = (row) => {
    if (drag.current.moved) { drag.current.moved = false; return }
    onRowClick?.(row)
  }

  return (
    <div
      ref={scrollRef}
      className={`overflow-x-auto select-none ${scrollInside ? 'overflow-y-auto' : ''}`}
      style={{
        cursor: onRowClick === undefined ? undefined : 'grab',
        maxHeight: scrollInside ? 'calc(100vh - 180px)' : undefined,
      }}
      onMouseDown={onMouseDown}
    >
      <table className="w-full text-left text-sm">
        <thead className={scrollInside ? 'sticky top-0 z-10' : ''}>
          <tr className={`border-b border-ink-100 dark:border-white/10 ${scrollInside ? 'bg-ink-100 dark:bg-ink-900' : 'bg-ink-50/60 dark:bg-ink-900/60'}`}>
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
