import React, { useCallback, useLayoutEffect, useRef } from 'react'

// Grows with the content up to this height, then scrolls (and can still be
// dragged taller by the user).
const MAX_AUTO_HEIGHT = 480

/**
 * Multi-line input for notes/comments/descriptions. Grows as the user types
 * so longer notes (paragraphs, bullet lists) are fully visible while writing
 * instead of squeezed into 2-3 lines. Text is stored exactly as typed —
 * Enter makes a new line.
 */
export default function Textarea({ error, className = '', rows = 4, value, onChange, ...props }) {
  const ref = useRef(null)

  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    // With height reset to auto, scrollHeight is max(content, `rows` lines).
    el.style.height = 'auto'
    const full = el.scrollHeight + 2
    el.style.height = `${Math.min(full, MAX_AUTO_HEIGHT)}px`
    el.style.overflowY = full > MAX_AUTO_HEIGHT ? 'auto' : 'hidden'
  }, [])

  // Re-fit when the value changes from outside too (edit forms loading a
  // saved note, form reset after save).
  useLayoutEffect(() => { fit() }, [value, fit])

  return (
    <textarea
      ref={ref}
      rows={rows}
      value={value}
      onChange={(e) => { onChange?.(e); fit() }}
      className={`input-base h-auto resize-y leading-relaxed ${error ? 'border-rose-400 dark:border-rose-500 focus-visible:ring-rose-300' : ''} ${className}`}
      {...props}
    />
  )
}
