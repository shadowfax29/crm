import React from 'react'

export default function FormField({ label, required, error, hint, children, className = '' }) {
  return (
    <div className={className}>
      {label && (
        <label className="label-base">
          {label} {required && <span className="text-rose-500 dark:text-rose-400">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-ink-400 dark:text-ink-500">{hint}</p>
      ) : null}
    </div>
  )
}
