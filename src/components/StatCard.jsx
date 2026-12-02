import React from 'react'

export default function StatCard({ label, value, icon: Icon, tint = 'brand', hint }) {
  const tints = {
    brand: 'bg-brand-50 dark:bg-brand-500/15 text-brand-600 dark:text-brand-400',
    emerald: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    amber: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400',
    violet: 'bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-400',
    rose: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400',
  }
  return (
    <div className="border border-ink-100 dark:border-white/10 bg-white dark:bg-ink-900 p-4">
      <div className="flex items-center justify-between">
        <p className="font-secondary text-[10.5px] font-semibold uppercase tracking-[0.2em] text-ink-400 dark:text-ink-500">{label}</p>
        {Icon && <span className={`flex h-8 w-8 items-center justify-center ${tints[tint]}`}><Icon size={15} /></span>}
      </div>
      <p className="mt-2 text-2xl font-bold text-ink-900 dark:text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-400 dark:text-ink-500">{hint}</p>}
    </div>
  )
}
