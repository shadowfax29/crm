import React from 'react'
import { Loader2 } from 'lucide-react'

// Matches the login/2FA flow's CTA language: filled border-matched primary
// that inverts to outline on hover, bordered-transparent secondary — instead
// of the old soft-shadow/no-border look.
const variants = {
  primary: 'bg-brand-600 text-white border border-brand-600 hover:bg-transparent hover:text-brand-600 dark:hover:text-brand-400',
  secondary: 'bg-transparent text-ink-700 dark:text-ink-200 border border-ink-300 dark:border-white/10 hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400',
  ghost: 'text-ink-600 dark:text-ink-300 border border-transparent hover:bg-ink-100 dark:hover:bg-ink-800',
  danger: 'bg-rose-600 text-white border border-rose-600 hover:bg-transparent hover:text-rose-500',
  dangerGhost: 'text-rose-600 dark:text-rose-400 border border-transparent hover:bg-rose-50 dark:hover:bg-rose-500/15',
}

// Fixed heights (not padding-driven) so a button sitting next to an Input or
// Select in the same row lines up exactly — h-8/h-10 here match Select's own
// compact/default heights precisely, not just approximately.
const sizes = {
  sm: 'h-8 px-2.5 text-[11px] gap-1.5',
  md: 'h-10 px-3.5 text-xs gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
}

export default function Button({ children, variant = 'primary', size = 'md', icon: Icon, iconPosition = 'left', loading, className = '', ...props }) {
  const iconEl = loading ? <Loader2 size={15} className="animate-spin" /> : Icon ? <Icon size={15} /> : null
  return (
    <button
      className={`inline-flex items-center justify-center whitespace-nowrap font-bold uppercase tracking-wide transition-colors focus-ring disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={loading || props.disabled}
      {...props}
    >
      {iconPosition === 'left' && iconEl}
      {children}
      {iconPosition === 'right' && iconEl}
    </button>
  )
}
