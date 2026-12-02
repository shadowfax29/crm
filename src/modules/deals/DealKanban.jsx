import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Badge from '../../components/ui/Badge'
import { formatDate } from '../../utils/date'

const DEAL_STAGES = ['Lead - Assigned', 'In-discussion', 'Won', 'Gone Cold', 'Lost', 'Reassigned']

const STAGE_TINT = {
  'Lead - Assigned': 'border-t-brand-400', 'In-discussion': 'border-t-amber-400', 'Gone Cold': 'border-t-ink-400', Lost: 'border-t-rose-400', Reassigned: 'border-t-violet-400',
}

export default function DealKanban({ deals, onStageChange, canEdit = true }) {
  const [draggingId, setDraggingId] = useState(null)
  const [overStage, setOverStage] = useState(null)

  const handleDrop = (stage) => {
    setOverStage(null)
    if (!draggingId) return
    const deal = deals.find((d) => d.id === draggingId)
    setDraggingId(null)
    if (!deal || deal.stage === stage) return
    onStageChange(deal, stage)
  }

  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {DEAL_STAGES.map((stage) => {
        const stageDeals = deals.filter((d) => d.stage === stage)
        const isOver = overStage === stage
        return (
          <div
            key={stage}
            className="w-72 shrink-0"
            onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOverStage(stage) } }}
            onDragLeave={() => setOverStage((s) => (s === stage ? null : s))}
            onDrop={(e) => { e.preventDefault(); handleDrop(stage) }}
          >
            <div className="mb-2.5 flex items-center justify-between px-1">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400">{stage}</p>
              <span className="rounded-full bg-ink-100 dark:bg-ink-800 px-2 py-0.5 text-xs font-semibold text-ink-600 dark:text-ink-300">{stageDeals.length}</span>
            </div>
            <div
              className={`space-y-2.5 rounded-xl border-t-4 bg-ink-50/70 dark:bg-ink-900/70 p-2.5 transition-colors ${STAGE_TINT[stage]} min-h-[120px] ${isOver ? 'ring-2 ring-brand-400 ring-inset bg-brand-50/50 dark:bg-brand-500/10' : ''}`}
            >
              {stageDeals.map((d) => (
                <DealCard key={d.id} deal={d} canEdit={canEdit} dragging={draggingId === d.id} onDragStart={() => setDraggingId(d.id)} onDragEnd={() => setDraggingId(null)} />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function DealCard({ deal, canEdit, dragging, onDragStart, onDragEnd }) {
  const navigate = useNavigate()
  return (
    <div
      draggable={canEdit}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart() }}
      onDragEnd={onDragEnd}
      onClick={() => navigate(`/deals/${deal.id}`)}
      className={`cursor-pointer border border-ink-100 dark:border-white/10 bg-white dark:bg-ink-900 p-3 transition-opacity ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''} ${dragging ? 'opacity-40' : ''}`}
    >
      <p className="text-sm font-semibold text-ink-900 dark:text-white line-clamp-2">{deal.deal_name}</p>
      <p className="mt-0.5 text-xs text-ink-400 dark:text-ink-500">{deal.account_name}</p>
      <div className="mt-2.5 flex items-center justify-between">
        <Badge color="slate" dot={false}>{deal.deal_type || '—'}</Badge>
        <span className="text-xs font-semibold text-ink-600 dark:text-ink-300">{deal.current_mrr || '—'}</span>
      </div>
      <div className="mt-2 text-xs text-ink-400 dark:text-ink-500">{formatDate(deal.created_at)}</div>
    </div>
  )
}
