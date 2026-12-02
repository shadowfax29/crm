import React from 'react'
import { Star } from 'lucide-react'

/** Renders a 0–5 star rating from a raw stored value (e.g. "4.5"). Display only. */
export default function StarRating({ value, size = 13 }) {
  const num = Number(String(value ?? '').trim())
  if (value == null || value === '' || !Number.isFinite(num)) return <span className="text-ink-400">—</span>

  const clamped = Math.max(0, Math.min(5, num))
  const rounded = Math.round(clamped * 2) / 2

  return (
    <span className="inline-flex items-center gap-1">
      <span className="flex items-center">
        {Array.from({ length: 5 }).map((_, i) => {
          const fill = Math.max(0, Math.min(1, rounded - i))
          return (
            <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
              <Star size={size} className="absolute inset-0 text-ink-300 dark:text-ink-600" />
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star size={size} className="text-amber-400 fill-amber-400" />
              </span>
            </span>
          )
        })}
      </span>
      <span className="text-xs text-ink-500 dark:text-ink-400">{clamped}</span>
    </span>
  )
}
