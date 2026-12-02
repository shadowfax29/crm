import { useEffect, useRef, useState } from 'react'

// Keeps `active` visually true for at least `minMs` once it turns on, even
// if the real condition flips back off almost immediately — used so a fast
// table refresh still shows a deliberate, visible loading moment instead of
// a one-frame flicker.
const MIN_VISIBLE_MS = 2000

export default function useMinDuration(active, minMs = MIN_VISIBLE_MS) {
  const [visible, setVisible] = useState(active)
  const startedAt = useRef(active ? Date.now() : null)
  const hideTimeout = useRef(null)

  useEffect(() => {
    if (active) {
      if (hideTimeout.current) {
        clearTimeout(hideTimeout.current)
        hideTimeout.current = null
      }
      if (startedAt.current === null) startedAt.current = Date.now()
      setVisible(true)
    } else if (startedAt.current !== null) {
      const elapsed = Date.now() - startedAt.current
      const remaining = Math.max(0, minMs - elapsed)
      hideTimeout.current = setTimeout(() => {
        setVisible(false)
        startedAt.current = null
        hideTimeout.current = null
      }, remaining)
    }
  }, [active, minMs])

  useEffect(() => () => {
    if (hideTimeout.current) clearTimeout(hideTimeout.current)
  }, [])

  return visible
}
