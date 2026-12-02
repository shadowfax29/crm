import React from 'react'
import { History, Sparkles, Pencil, Trash2, ArrowRightLeft, Repeat, Download } from 'lucide-react'
import { Card, CardHeader, CardBody } from './ui/Card'
import EmptyState from './ui/EmptyState'
import { timeAgo } from '../utils/date'

const ICONS = {
  created: Sparkles,
  updated: Pencil,
  deleted: Trash2,
  converted: ArrowRightLeft,
  status_changed: ArrowRightLeft,
  reassigned: Repeat,
  assigned: Repeat,
  exported: Download,
  email: Sparkles,
}

export default function ActivityTimeline({ activities }) {
  return (
    <Card>
      <CardHeader title="Activity History" subtitle="Who did what, and when" icon={History} />
      <CardBody>
        {activities?.length ? (
          <ol className="max-h-[28rem] space-y-4 overflow-y-auto pr-1">
            {activities.map((a) => {
              const Icon = ICONS[a.action] || Sparkles
              return (
                <li key={a.id} className="flex gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink-100 dark:bg-ink-800 text-ink-500 dark:text-ink-400">
                    <Icon size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap break-words text-sm text-ink-700 dark:text-ink-200">{a.detail}</p>
                    <p className="text-xs text-ink-400 dark:text-ink-500">{a.actor} · {timeAgo(a.createdAt || a.created_at)}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        ) : (
          <EmptyState title="No activity yet" description="Actions on this record will appear here." />
        )}
      </CardBody>
    </Card>
  )
}
