import React from 'react'

const COL_CLASSES = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' }

export function InfoGrid({ items, cols = 2 }) {
  return (
    <div className={`grid grid-cols-1 gap-x-6 gap-y-4 ${COL_CLASSES[cols] || COL_CLASSES[2]}`}>
      {items.map(({ label, value }) => (
        <div key={label}>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">{label}</p>
          <p className="mt-1 text-sm font-medium text-ink-800 dark:text-ink-100 break-words">{value ?? '—'}</p>
        </div>
      ))}
    </div>
  )
}
