import React, { useState } from 'react'
import { Pencil, Check, X } from 'lucide-react'
import Button from './ui/Button'
import Textarea from './ui/Textarea'
import { timeAgo } from '../utils/date'
import FormattedText from './ui/FormattedText'

/** One timestamped note in an append-only notes list (Leads, Meetings, …) —
 * anyone can add a note, only its author (or Root) can edit it in place. */
export default function NoteItem({ note, currentUserId, onSave }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note.body)
  const canEdit = note.created_by_id === currentUserId

  const save = async () => {
    await onSave(note.id, text)
    setEditing(false)
  }

  return (
    <li className="rounded-lg border border-ink-100 dark:border-white/10 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink-700 dark:text-ink-200">
          {note.created_by_name}{note.created_by_team ? ` · ${note.created_by_team}` : ''}
        </p>
        <div className="flex items-center gap-2">
          <p className="text-[11px] text-ink-400">{timeAgo(note.created_at)}{note.updated_at !== note.created_at ? ' (edited)' : ''}</p>
          {canEdit && !editing && (
            <button onClick={() => setEditing(true)} className="text-ink-400 hover:text-brand-600"><Pencil size={12} /></button>
          )}
        </div>
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" icon={Check} onClick={save}>Save</Button>
            <Button size="sm" variant="secondary" icon={X} onClick={() => { setEditing(false); setText(note.body) }}>Cancel</Button>
          </div>
        </div>
      ) : (
        <FormattedText className="mt-1.5 text-sm text-ink-700 dark:text-ink-200" text={note.body} />
      )}
    </li>
  )
}
