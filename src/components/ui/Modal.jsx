import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export default function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', noPadding = false }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null

  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl', '2xl': 'max-w-7xl', full: 'max-w-[96vw]' }

  // Rendered via a portal straight to <body> — not inline in the page tree.
  // AppShell's route-content wrapper carries the "rise" entrance animation
  // (a transform, kept alive after it finishes by animation-fill-mode:both),
  // and ANY active transform on an ancestor opens a new stacking context —
  // trapping this modal's z-index inside it, so it loses to the Topbar/
  // Sidebar's z-index at the real document level instead of covering them.
  // A portal sidesteps that regardless of which page/animation state opened it.
  return createPortal((
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 px-4 py-8 backdrop-blur-[2px]">
      {/* flex-col + shrink-0 header/footer + the body as the only scrolling
          region — the whole panel is capped at 85vh so a long form's footer
          (Cancel/Save) is always pinned in view instead of scrolling off the
          bottom of an unbounded, top-anchored overlay. */}
      <div className={`flex max-h-[85vh] w-full ${widths[size]} flex-col animate-[fadeIn_.15s_ease-out] border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 shadow-pop`}>
        <div className="flex shrink-0 items-start justify-between border-b border-ink-100 dark:border-white/10 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-ink-900 dark:text-white">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-ink-500 dark:text-ink-400">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-400 dark:text-ink-500 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-ink-700 dark:hover:text-ink-200 focus-ring">
            <X size={18} />
          </button>
        </div>
        <div className={`min-h-0 flex-1 ${noPadding ? 'overflow-hidden flex' : 'overflow-y-auto px-6 py-5'}`}>{children}</div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-ink-100 dark:border-white/10 px-6 py-4">{footer}</div>}
      </div>
    </div>
  ), document.body)
}
