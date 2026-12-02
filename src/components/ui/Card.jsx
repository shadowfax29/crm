import React from 'react'

export function Card({ children, className = '', ...props }) {
  return (
    <div className={`rounded border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 ${className}`} {...props}>
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action, icon: Icon }) {
  return (
    <div className="flex items-center justify-between border-b border-ink-100 dark:border-white/10 px-5 py-4">
      <div className="flex items-center gap-2.5">
        {Icon && (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 dark:bg-brand-500/15 text-brand-600 dark:text-brand-400">
            <Icon size={16} />
          </span>
        )}
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-ink-900 dark:text-white">{title}</h3>
          {subtitle && <p className="text-xs text-ink-500 dark:text-ink-400">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

export function CardBody({ children, className = '' }) {
  return <div className={`px-5 py-4 ${className}`}>{children}</div>
}
