import React from 'react'

export function ownerColumn() {
  return {
    key: 'createdBy',
    header: 'Created by',
    render: (r) => <span className="text-xs">{r.createdBy || '—'}</span>,
  }
}

export function withOwnerColumn(columns, isRoot) {
  if (!isRoot) return columns
  const idx = columns.findIndex((c) => c.key === 'actions')
  const col = ownerColumn()
  if (idx === -1) return [...columns, col]
  return [...columns.slice(0, idx), col, ...columns.slice(idx)]
}
