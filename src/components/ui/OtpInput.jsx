import React, { useRef } from 'react'

/** 6 individual boxes for a numeric OTP — auto-advances on entry, moves back
 * on backspace, supports arrow-key navigation, and fills all boxes from a
 * single pasted code. */
export default function OtpInput({ value, onChange, length = 6, autoFocus }) {
  const digits = value.padEnd(length, ' ').split('').map((c) => (c === ' ' ? '' : c))
  const refs = useRef([])

  const setDigit = (i, d) => {
    const next = digits.slice()
    next[i] = d
    onChange(next.join('').trimEnd())
  }

  // maxLength=1 per box (below) means the browser only ever hands us the
  // single latest keystroke here — replacing whatever was in the box, not
  // appending to it — so this only has to deal with one character at a time.
  const onInput = (i, e) => {
    const raw = e.target.value.replace(/\D/g, '')
    const d = raw.slice(-1)
    setDigit(i, d)
    if (d && i < length - 1) refs.current[i + 1]?.focus()
  }

  const onKeyDown = (i, e) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      refs.current[i - 1]?.focus()
    } else if (e.key === 'ArrowLeft' && i > 0) {
      refs.current[i - 1]?.focus()
    } else if (e.key === 'ArrowRight' && i < length - 1) {
      refs.current[i + 1]?.focus()
    }
  }

  const onPaste = (i, e) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '')
    if (!text) return
    e.preventDefault()
    const chars = text.split('')
    let idx = i
    for (const c of chars) {
      setDigit(idx, c)
      idx += 1
      if (idx >= length) break
    }
    refs.current[Math.min(i + chars.length, length - 1)]?.focus()
  }

  return (
    <div className="flex justify-center gap-2">
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && i === 0}
          maxLength={1}
          value={digits[i] || ''}
          onChange={(e) => onInput(i, e)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => onPaste(i, e)}
          onFocus={(e) => e.target.select()}
          className="h-12 w-11 rounded-xl border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 text-center text-lg font-semibold text-ink-900 dark:text-white outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-400/40"
        />
      ))}
    </div>
  )
}
