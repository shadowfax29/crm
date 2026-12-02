import React from 'react'
import useMinDuration from '../hooks/useMinDuration'

// Self-contained per-table loading indicator — no cross-component global
// state, so it can't miss an update depending on mount order. Render it as
// the first child inside the Card, directly above the Table.
export default function TableLoadingBar({ loading }) {
  const visible = useMinDuration(loading)
  if (!visible) return null
  return (
    <div className="tm-table-loading-bar" aria-hidden="true">
      <div className="tm-table-loading-bar__sweep" />
    </div>
  )
}
