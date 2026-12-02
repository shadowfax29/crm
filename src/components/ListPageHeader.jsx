import React from 'react'
import { Plus, SlidersHorizontal } from 'lucide-react'
import Button from './ui/Button'
import Select from './ui/Select'

/**
 * Page-level header: title/subtitle/Add action, plus dropdown Filters.
 * Search and column selection live in TableToolbar, right above the table itself.
 */
export default function ListPageHeader({
  title, subtitle, count, filters = [], onAdd, addLabel, extraFilters, onApply,
}) {
  return (
    <div className="mb-4">
      {(title || onAdd) && (
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          {title && <h1 className="text-2xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{title} {typeof count === 'number' && <span className="ml-1 font-secondary text-base font-medium normal-case tracking-normal text-ink-400 dark:text-ink-500">({count})</span>}</h1>}
          {subtitle && <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{subtitle}</p>}
        </div>
        {onAdd && (
          <Button icon={Plus} onClick={onAdd}>{addLabel || 'Add New'}</Button>
        )}
      </div>
      )}
      {(filters.length > 0 || extraFilters) && (
        <div className="flex flex-wrap items-end gap-2 rounded border border-ink-200 dark:border-white/10 bg-ink-50/60 dark:bg-ink-900/40 px-3 py-2">
          <span className="flex shrink-0 items-center gap-1 self-center font-secondary text-[10.5px] font-semibold uppercase tracking-[0.2em] text-ink-400 dark:text-ink-500"><SlidersHorizontal size={13} /> Filters</span>
          {filters.map((f) => (
            <div key={f.key} className="w-max min-w-[140px] max-w-full">
              {/* Label stays visible whether or not a value is picked — a
                  native <select> replaces its own text with the chosen
                  option, so the field name has to live outside it, not as
                  the placeholder option's text (which disappears once
                  something is selected). Keeps this consistent with
                  MultiSelect's always-visible "Label: value" elsewhere. */}
              <p className="mb-1 truncate font-secondary text-[9.5px] font-semibold uppercase tracking-wider text-ink-400 dark:text-ink-500">{f.label}</p>
              <Select value={f.value} onChange={(e) => f.onChange(e.target.value)}>
                <option value="">All</option>
                {f.options.map((opt) => (
                  <option key={typeof opt === 'object' ? opt.value : opt} value={typeof opt === 'object' ? opt.value : opt}>
                    {typeof opt === 'object' ? opt.label : opt}
                  </option>
                ))}
              </Select>
            </div>
          ))}
          {extraFilters}
          {onApply && <Button size="sm" variant="secondary" onClick={onApply}>Apply</Button>}
        </div>
      )}
    </div>
  )
}
