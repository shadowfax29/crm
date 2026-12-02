import React from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

export default function Breadcrumbs({ items }) {
  return (
    <nav className="mb-1 flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-400">
      {items.map((item, i) => (
        <React.Fragment key={i}>
          {i > 0 && <ChevronRight size={12} className="text-ink-300 dark:text-ink-600" />}
          {item.to ? (
            <Link to={item.to} className="font-medium hover:text-brand-600 dark:hover:text-brand-400">{item.label}</Link>
          ) : (
            <span className="font-medium text-ink-700 dark:text-ink-200">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  )
}
