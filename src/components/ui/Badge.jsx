import React from 'react'

// NOTE: dot + pill classes are listed explicitly (not derived via string
// concatenation) so Tailwind's JIT content-scanner can find them.
const palette = {
  slate: { pill: 'bg-ink-100 dark:bg-ink-800 text-ink-600 dark:text-ink-300', dot: 'bg-ink-500 dark:bg-ink-400' },
  blue: { pill: 'bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-300', dot: 'bg-brand-500' },
  green: { pill: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500' },
  amber: { pill: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300', dot: 'bg-amber-500' },
  red: { pill: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', dot: 'bg-rose-500' },
  purple: { pill: 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300', dot: 'bg-violet-500' },
  teal: { pill: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300', dot: 'bg-teal-500' },
}

// Central status -> color mapping so badges look consistent everywhere
const STATUS_COLOR = {
  New: 'blue', Contacted: 'amber', Qualified: 'purple', Converted: 'green', Unqualified: 'slate',
  Active: 'green', Inactive: 'slate', Lost: 'red', Won: 'green',
  New_deal: 'blue', Discussion: 'amber', Negotiation: 'purple', Proposal: 'teal',
  Scheduled: 'blue', Completed: 'green', Cancelled: 'red', Rescheduled: 'amber',
  'At Risk': 'amber', Churned: 'red', Paused: 'amber',
  Draft: 'slate', Sent: 'blue', 'Under TapMind Approval': 'amber', 'Update Required': 'red',
  'Sent to Publisher': 'blue', 'Publisher Approval': 'amber', 'Publisher Signed': 'green', Stored: 'teal',
  'Left Org': 'red', OOO: 'amber',
  High: 'green', Medium: 'amber', Low: 'slate',
  // Zoho Sign statuses
  Sending: 'blue', 'In Progress': 'amber', Declined: 'red', Recalled: 'red', Expired: 'red', Error: 'red',
}

export default function Badge({ children, color, dot = true, className = '' }) {
  const resolved = palette[color] ? color : (STATUS_COLOR[children] || 'slate')
  const p = palette[resolved]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-secondary text-[10.5px] font-semibold uppercase tracking-[0.15em] ${p.pill} ${className}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${p.dot}`} />}
      {children}
    </span>
  )
}
