import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Paperclip } from 'lucide-react'
import { tktApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'

const STATUS_COLOR = {
  OPEN: 'blue', PENDING: 'yellow', ANSWERED: 'purple',
  RESOLVED: 'green', CLOSED: 'gray', SPAM: 'red',
}
const PRIORITY_COLOR = { URGENT: 'red', HIGH: 'orange', MEDIUM: 'blue', LOW: 'gray' }

// Decode HTML entities and strip migration backslash artifacts
function renderHtml(raw) {
  if (!raw) return ''
  const el = document.createElement('textarea')
  el.innerHTML = raw
  const decoded = el.value
  return decoded
    .replace(/\\\\r\\\\n/g, '')
    .replace(/\\\\r/g, '')
    .replace(/\\\\n/g, '')
    .replace(/\\r\\n/g, '')
    .replace(/\\r/g, '')
    .replace(/\\n/g, '')
}

function ago(ts) {
  if (!ts) return '—'
  const diff = Date.now() - new Date(ts).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

function fmt(dt) {
  if (!dt) return '—'
  return new Date(dt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

// ── Live timer (counts up from createdAt) ────────────────────────────────────

function useTicketTimer(createdAt) {
  const [secs, setSecs] = useState(() => createdAt ? Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000) : 0)
  useEffect(() => {
    if (!createdAt) return
    const id = setInterval(() => {
      setSecs(Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000))
    }, 1000)
    return () => clearInterval(id)
  }, [createdAt])
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  return { h, m, s, totalSecs: secs }
}

function TimerDisplay({ createdAt }) {
  const { h, m, s } = useTicketTimer(createdAt)
  const pad = (n) => String(n).padStart(2, '0')

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-3">Time on this ticket</p>
      <div className="flex items-end gap-1 mb-1">
        {/* Hours */}
        <div className="text-center">
          <div className="flex gap-0.5">
            {String(h).padStart(2, '0').split('').map((d, i) => (
              <span key={i} className="inline-flex items-center justify-center w-7 h-10 rounded bg-ink-100 dark:bg-ink-800 text-2xl font-mono font-black text-ink-900 dark:text-white leading-none">{d}</span>
            ))}
          </div>
        </div>
        <span className="text-2xl font-black text-ink-400 mb-1 leading-none">:</span>
        {/* Minutes */}
        <div className="text-center">
          <div className="flex gap-0.5">
            {pad(m).split('').map((d, i) => (
              <span key={i} className="inline-flex items-center justify-center w-7 h-10 rounded bg-ink-100 dark:bg-ink-800 text-2xl font-mono font-black text-ink-900 dark:text-white leading-none">{d}</span>
            ))}
          </div>
        </div>
        <span className="text-2xl font-black text-ink-400 mb-1 leading-none">:</span>
        {/* Seconds */}
        <div className="text-center">
          <div className="flex gap-0.5">
            {pad(s).split('').map((d, i) => (
              <span key={i} className="inline-flex items-center justify-center w-7 h-10 rounded bg-ink-100 dark:bg-ink-800 text-2xl font-mono font-black text-ink-900 dark:text-white leading-none">{d}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="flex gap-3 text-[10px] font-bold uppercase tracking-widest text-ink-400 mt-1 ml-0.5">
        <span className="w-[58px]">Hours</span>
        <span className="w-[58px]">Minutes</span>
        <span className="w-[58px]">Seconds</span>
      </div>
      <p className="mt-2 text-xs text-ink-400 leading-relaxed">Time since the ticket was raised, worked out from its messages.</p>
    </div>
  )
}

// ── Time & Laps tab ──────────────────────────────────────────────────────────

function secsToHMS(secs) {
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function TimeLapsTab({ ticketKey, ticket }) {
  const { totalSecs } = useTicketTimer(ticket.createdAt)
  const [periods, setPeriods] = useState(null)
  const toast = useToast()

  useEffect(() => {
    tktApi.history(ticketKey)
      .then((r) => setPeriods(r.response?.periods || []))
      .catch((err) => toast.error(err.message))
  }, [ticketKey])

  const laps = (periods || []).map((p, i) => {
    const start = new Date(p.from).getTime()
    const end = p.to ? new Date(p.to).getTime() : Date.now()
    const secs = Math.max(0, Math.floor((end - start) / 1000))
    return { ...p, lapNum: i + 1, secs, isRunning: !p.to }
  })

  const totalH = Math.floor(totalSecs / 3600)
  const totalM = Math.floor((totalSecs % 3600) / 60)
  const totalS = totalSecs % 60

  if (periods === null) return <div className="p-6 text-center text-xs text-ink-400">Loading laps…</div>

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between p-3 rounded-lg bg-ink-50 dark:bg-ink-800/60">
        <span className="text-xs font-semibold text-ink-600 dark:text-ink-400 uppercase tracking-wide">Total time on ticket</span>
        <span className="font-mono text-lg font-bold text-ink-900 dark:text-white">
          {String(totalH).padStart(2, '0')}:{String(totalM).padStart(2, '0')}:{String(totalS).padStart(2, '0')}
        </span>
      </div>

      {laps.length === 0 ? (
        <p className="text-xs text-ink-400 text-center py-4">No laps yet.</p>
      ) : (
        <div className="overflow-x-auto rounded border border-ink-100 dark:border-white/10">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-ink-50 dark:bg-ink-800/60">
                {['Lap #', 'Owner', 'Team', 'Status', 'Ended by', 'Time'].map((h) => (
                  <th key={h} className="px-3 py-2 text-left font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {laps.map((lap) => (
                <tr key={lap.id || lap.lapNum} className={`border-t border-ink-100 dark:border-white/5 ${lap.isRunning ? 'bg-orange-50 dark:bg-orange-900/10' : ''}`}>
                  <td className="px-3 py-2 font-bold text-ink-700 dark:text-ink-200">{lap.lapNum}</td>
                  <td className="px-3 py-2 text-ink-700 dark:text-ink-200">{lap.assignee || <span className="italic text-ink-400">unassigned</span>}</td>
                  <td className="px-3 py-2 text-ink-500">{lap.team || <span className="italic text-ink-400">none</span>}</td>
                  <td className="px-3 py-2">
                    <span className="rounded bg-ink-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-ink-600 dark:text-ink-300">{lap.status}</span>
                  </td>
                  <td className="px-3 py-2 text-ink-500">{lap.endedBecause || (lap.isRunning ? <span className="font-bold text-orange-500">running</span> : '—')}</td>
                  <td className="px-3 py-2 font-mono font-bold text-ink-700 dark:text-ink-200 whitespace-nowrap">{secsToHMS(lap.secs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── History tab ──────────────────────────────────────────────────────────────

const EVENT_BADGE = {
  create:       { label: 'Created',     bg: 'bg-brand-500' },
  reply:        { label: 'Reply',       bg: 'bg-orange-500' },
  REPLY:        { label: 'Reply',       bg: 'bg-orange-500' },
  note:         { label: 'Note',        bg: 'bg-amber-500' },
  NOTE:         { label: 'Note',        bg: 'bg-amber-500' },
  status:       { label: 'Status',      bg: 'bg-blue-500' },
  assign:       { label: 'Assigned',    bg: 'bg-green-500' },
  route:        { label: 'Routed',      bg: 'bg-purple-500' },
  transfer:     { label: 'Transfer',    bg: 'bg-indigo-500' },
  recategorize: { label: 'Category',   bg: 'bg-teal-500' },
  field:        { label: 'Field',       bg: 'bg-sky-500' },
  open:         { label: 'Viewed',      bg: 'bg-ink-400' },
  reopen:       { label: 'Reopened',    bg: 'bg-emerald-500' },
  close:        { label: 'Closed',      bg: 'bg-ink-500' },
  resolve:      { label: 'Resolved',    bg: 'bg-green-600' },
  spam:         { label: 'Spam',        bg: 'bg-rose-500' },
}

function HistoryTab({ ticketKey }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const toast = useToast()

  useEffect(() => {
    tktApi.history(ticketKey)
      .then((r) => setData(r.response))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false))
  }, [ticketKey])

  if (loading) return <div className="p-6 text-center text-xs text-ink-400">Loading history…</div>
  if (!data) return null

  const periods = data.periods || []
  const events = data.events || []

  return (
    <div className="p-4 space-y-6">
      {/* WHO HELD IT */}
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-3">Who held it</p>
        {periods.length === 0 ? (
          <p className="text-xs text-ink-400 text-center py-3">No period data yet.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-ink-100 dark:border-white/10">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-ink-50 dark:bg-ink-800/60">
                  {['Team', 'Holder', 'Status', 'From', 'To', 'Ended because'].map((h) => (
                    <th key={h} className="px-3 py-2 text-left font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periods.map((p, i) => {
                  const isOpen = !p.to
                  return (
                    <tr key={p.id || i} className={`border-t border-ink-100 dark:border-white/5 ${isOpen ? 'bg-orange-50 dark:bg-orange-900/10' : ''}`}>
                      <td className="px-3 py-2 text-ink-700 dark:text-ink-200">{p.team || <span className="italic text-ink-400">None</span>}</td>
                      <td className="px-3 py-2 text-ink-700 dark:text-ink-200">{p.assignee || <span className="italic text-ink-400">Unassigned</span>}</td>
                      <td className="px-3 py-2">
                        <span className="rounded bg-ink-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-ink-600 dark:text-ink-300">{p.status}</span>
                      </td>
                      <td className="px-3 py-2 text-ink-500 whitespace-nowrap">{fmt(p.from)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {isOpen ? <span className="font-bold text-orange-500">running</span> : <span className="text-ink-500">{fmt(p.to)}</span>}
                      </td>
                      <td className="px-3 py-2 text-ink-500">{p.endedBecause || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* EVENT LOG */}
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-3">Event log</p>
        {events.length === 0 ? (
          <p className="text-xs text-ink-400 text-center py-3">No events yet.</p>
        ) : (
          <div className="space-y-1">
            {events.map((ev) => {
              const badge = EVENT_BADGE[ev.type] || { label: ev.type, bg: 'bg-ink-400' }
              return (
                <div key={ev.id} className="flex items-start gap-3 py-2 border-b border-ink-100 dark:border-white/5 last:border-0 text-xs">
                  <span className={`shrink-0 mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${badge.bg}`}>{badge.label}</span>
                  <div className="flex-1 min-w-0">
                    <span className="font-semibold text-ink-800 dark:text-ink-200">{ev.actor || 'System'}</span>
                    {ev.details && <span className="ml-1.5 text-ink-500 dark:text-ink-400">{ev.details}</span>}
                  </div>
                  <span className="shrink-0 text-ink-400 whitespace-nowrap">{ago(ev.at)}</span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Composer (Reply / Internal Note) ─────────────────────────────────────────

function MessageComposer({ ticketKey, perms, onDone }) {
  const toast = useToast()
  const fileInputRef = useRef(null)
  const [tab, setTab] = useState('reply')
  const [body, setBody] = useState('')
  const [files, setFiles] = useState([])
  const [saving, setSaving] = useState(false)

  const addFiles = (e) => {
    const added = Array.from(e.target.files || [])
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name + f.size))
      return [...prev, ...added.filter((f) => !existing.has(f.name + f.size))]
    })
    e.target.value = ''
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!body.trim() && files.length === 0) return
    setSaving(true)
    try {
      if (tab === 'reply') {
        await tktApi.reply(ticketKey, body.trim())
      } else {
        await tktApi.note(ticketKey, body.trim())
      }
      if (files.length > 0) {
        try { await tktApi.uploadAttachments(ticketKey, files) } catch {}
      }
      toast.success(tab === 'reply' ? 'Reply sent.' : 'Note added.')
      setBody('')
      setFiles([])
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const isNote = tab === 'note'

  return (
    <div className={`border-t border-ink-100 dark:border-white/5 ${isNote ? 'bg-amber-50/50 dark:bg-amber-900/5' : ''}`}>
      {/* Tab switcher */}
      <div className="flex border-b border-ink-100 dark:border-white/5">
        {perms.canReply && (
          <button
            type="button"
            onClick={() => setTab('reply')}
            className={`px-5 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${tab === 'reply' ? 'bg-brand-500 text-white' : 'text-ink-500 dark:text-ink-400 hover:text-ink-800 dark:hover:text-ink-200 hover:bg-ink-50 dark:hover:bg-white/5'}`}
          >
            Reply to Requester
          </button>
        )}
        {perms.canNote && (
          <button
            type="button"
            onClick={() => setTab('note')}
            className={`px-5 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${tab === 'note' ? 'bg-amber-500 text-white' : 'text-ink-500 dark:text-ink-400 hover:text-ink-800 dark:hover:text-ink-200 hover:bg-ink-50 dark:hover:bg-white/5'}`}
          >
            Internal Note
          </button>
        )}
      </div>
      <form onSubmit={handleSubmit} className="p-4">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={isNote ? 'Write an internal note (only your team sees this)…' : 'Write your reply…'}
          rows={4}
          className={`w-full rounded border px-3 py-2.5 text-sm placeholder-ink-400 focus:outline-none resize-none transition-colors ${isNote ? 'border-amber-300 dark:border-amber-700/50 bg-white dark:bg-ink-800 text-ink-800 dark:text-ink-200 focus:border-amber-500' : 'border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 text-ink-800 dark:text-ink-200 focus:border-brand-500'}`}
        />

        {/* Attached files preview */}
        {files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {files.map((f, i) => (
              <span key={i} className="flex items-center gap-1 px-2 py-1 rounded bg-ink-100 dark:bg-ink-800 text-xs text-ink-600 dark:text-ink-300">
                <Paperclip size={10} className="shrink-0" />
                <span className="max-w-[120px] truncate">{f.name}</span>
                <button type="button" onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))} className="text-ink-400 hover:text-rose-500 ml-0.5">×</button>
              </span>
            ))}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 text-xs text-ink-400 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
          >
            <Paperclip size={13} /> Attach files
          </button>
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={addFiles} />
          <button
            type="submit"
            disabled={(!body.trim() && files.length === 0) || saving}
            className={`flex items-center gap-2 h-9 px-5 rounded text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-40 ${isNote ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-brand-500 hover:bg-brand-600 text-white'}`}
          >
            {saving ? '…' : isNote ? 'Add Note' : '→ Send Reply'}
          </button>
        </div>
      </form>
    </div>
  )
}

// ── Right sidebar ─────────────────────────────────────────────────────────────

function WorkSidebar({ ticket, onRefresh }) {
  const toast = useToast()
  const { perms = {} } = { perms: ticket.permissions }
  const [acting, setActing] = useState(false)
  const [reassignOpen, setReassignOpen] = useState(false)
  const [handOffOpen, setHandOffOpen] = useState(false)
  const [handOffTeam, setHandOffTeam] = useState('')
  const [handOffReason, setHandOffReason] = useState('')
  const [teams, setTeams] = useState([])
  const [teamsLoaded, setTeamsLoaded] = useState(false)

  const act = async (fn, msg) => {
    setActing(true)
    try { await fn(); toast.success(msg); onRefresh() }
    catch (err) { toast.error(err.message) }
    finally { setActing(false) }
  }

  const loadTeams = () => {
    if (teamsLoaded) return
    tktApi.teams().then((r) => { setTeams((r.response || []).filter((t) => t.active !== false)); setTeamsLoaded(true) }).catch(() => {})
  }

  const isClosed = ticket.status === 'CLOSED' || ticket.status === 'SPAM'
  const assignItems = ticket.teamMembers || []

  return (
    <div className="space-y-4">
      {/* Timer */}
      <Card>
        <div className="p-4">
          <TimerDisplay createdAt={ticket.createdAt} />
        </div>
      </Card>

      {/* Details */}
      <Card>
        <div className="p-4 space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400">Details</p>
          <Row label="Assigner" value={ticket.requester?.name || 'Unknown'} />
          <Row label="Team" value={ticket.team?.name || <span className="italic text-ink-400">No team (Triage)</span>} />
          <Row label="Assignee" value={ticket.assignee?.name || <span className="italic text-ink-400">Unassigned</span>} />
          <Row label="Created" value={fmt(ticket.createdAt)} />
          <Row label="Updated" value={fmt(ticket.updatedAt)} />
          {ticket.firstResponseAt && <Row label="First reply" value={fmt(ticket.firstResponseAt)} />}
          {ticket.resolvedAt && <Row label="Resolved" value={fmt(ticket.resolvedAt)} />}
        </div>
      </Card>

      {/* Work on it */}
      {ticket.permissions?.isAgent && !isClosed && (
        <Card>
          <div className="p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400">Work on it</p>

            {/* Reassign */}
            {ticket.permissions?.canAssign && (
              <div>
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-ink-700 dark:text-ink-200">
                  <input type="checkbox" checked={reassignOpen} onChange={(e) => setReassignOpen(e.target.checked)} className="rounded" />
                  Reassign this ticket
                </label>
                {reassignOpen && assignItems.length > 0 && (
                  <div className="mt-2">
                    <select
                      className="w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 py-1.5 text-xs text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none"
                      defaultValue=""
                      onChange={(e) => { if (e.target.value) act(() => tktApi.assign(ticket.key, Number(e.target.value)), 'Reassigned.') }}
                    >
                      <option value="">Pick a person…</option>
                      {assignItems.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Team */}
            <div>
              <p className="text-xs font-semibold text-ink-500 dark:text-ink-400 mb-1 uppercase tracking-wide">Team</p>
              <select
                className="w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 py-1.5 text-xs text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none"
                value={ticket.team?.id || ''}
                onClick={loadTeams}
                onChange={(e) => { if (e.target.value && String(e.target.value) !== String(ticket.team?.id)) act(() => tktApi.transfer(ticket.key, Number(e.target.value), ''), 'Team updated.') }}
              >
                {!ticket.team && <option value="">No team (Triage)</option>}
                {ticket.team && <option value={ticket.team.id}>{ticket.team.name}</option>}
                {teams.filter((t) => t.id !== ticket.team?.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <p className="mt-0.5 text-xs text-ink-400">Moving it clears the assignee</p>
            </div>

            {/* Priority */}
            {ticket.permissions?.canSetPriority && (
              <div>
                <p className="text-xs font-semibold text-ink-500 dark:text-ink-400 mb-1 uppercase tracking-wide">Priority</p>
                <select
                  className="w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 py-1.5 text-xs text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none"
                  value={ticket.priority}
                  onChange={(e) => act(() => tktApi.priority(ticket.key, e.target.value), `Priority → ${e.target.value}`)}
                >
                  {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((p) => <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>)}
                </select>
              </div>
            )}

            {/* Status */}
            {ticket.permissions?.transitions?.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-ink-500 dark:text-ink-400 mb-1 uppercase tracking-wide">Status</p>
                <select
                  className="w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 py-1.5 text-xs text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none"
                  value={ticket.status}
                  onChange={(e) => { if (e.target.value !== ticket.status) act(() => tktApi.status(ticket.key, e.target.value), `Status → ${e.target.value}`) }}
                >
                  <option value={ticket.status}>{ticket.status.charAt(0) + ticket.status.slice(1).toLowerCase()} (current)</option>
                  {ticket.permissions.transitions.map((t) => <option key={t.to} value={t.to}>{t.to.charAt(0) + t.to.slice(1).toLowerCase()}</option>)}
                </select>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Hand off */}
      {ticket.permissions?.canTransfer && !isClosed && (
        <Card>
          <div className="p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400">Hand off</p>
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-ink-700 dark:text-ink-200">
              <input type="checkbox" checked={handOffOpen} onChange={(e) => { setHandOffOpen(e.target.checked); if (e.target.checked) loadTeams() }} className="rounded" />
              Hand off this ticket
            </label>
            {handOffOpen && (
              <div className="space-y-2">
                <select
                  className="w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 py-1.5 text-xs text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none"
                  value={handOffTeam}
                  onChange={(e) => setHandOffTeam(e.target.value)}
                >
                  <option value="">Select team…</option>
                  {teams.filter((t) => t.id !== ticket.team?.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <textarea
                  value={handOffReason}
                  onChange={(e) => setHandOffReason(e.target.value)}
                  placeholder="Reason (optional)"
                  rows={2}
                  className="w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 py-1.5 text-xs text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none resize-none"
                />
                <button
                  type="button"
                  disabled={!handOffTeam || acting}
                  onClick={() => act(() => tktApi.transfer(ticket.key, Number(handOffTeam), handOffReason), 'Handed off.').then(() => { setHandOffOpen(false); setHandOffTeam(''); setHandOffReason('') })}
                  className="w-full h-8 rounded text-xs font-bold uppercase tracking-wide bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-40 transition-colors"
                >
                  Hand off
                </button>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Reopen */}
      {ticket.permissions?.canReopen && (
        <Card>
          <div className="p-4">
            <button
              type="button"
              onClick={() => act(() => tktApi.reopen(ticket.key, ''), 'Ticket reopened.')}
              className="w-full h-8 rounded text-xs font-bold uppercase tracking-wide border border-ink-300 dark:border-white/10 text-ink-700 dark:text-ink-200 hover:border-brand-500 hover:text-brand-600 transition-colors"
            >
              Reopen ticket
            </button>
          </div>
        </Card>
      )}
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex gap-2 text-xs">
      <span className="w-20 shrink-0 font-semibold text-ink-500 dark:text-ink-400">{label}</span>
      <span className="text-ink-800 dark:text-ink-200">{value}</span>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TicketDetail() {
  const { key } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [ticket, setTicket] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('conversation')

  const load = async () => {
    setLoading(true)
    try {
      const r = await tktApi.get(key)
      setTicket(r.response)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [key])

  if (loading) return <div className="tm-bg p-8 text-center text-sm text-ink-400">Loading ticket…</div>
  if (!ticket) return <div className="tm-bg p-8 text-center text-sm text-rose-500">Ticket not found.</div>

  const { permissions: perms = {} } = ticket
  const isComposerVisible = perms.canReply || perms.canNote

  const TABS = [
    { key: 'conversation', label: 'Conversation' },
    ...(perms.isAgent ? [
      { key: 'history', label: 'History' },
      { key: 'timelaps', label: 'Time & Laps' },
    ] : []),
  ]

  return (
    <div className="tm-bg">
      {/* Back */}
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-3 flex items-center gap-1.5 text-xs text-ink-500 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
      >
        <ArrowLeft size={13} /> Back
      </button>

      {/* Ticket header */}
      <div className="mb-4">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <span className="font-mono text-sm font-bold text-ink-500 dark:text-ink-400">{ticket.key}</span>
          <Badge color={STATUS_COLOR[ticket.status] || 'gray'}>{ticket.status}</Badge>
          <Badge color={PRIORITY_COLOR[ticket.priority] || 'gray'}>{ticket.priority}</Badge>
        </div>
        <h1 className="text-xl font-extrabold tracking-tight text-ink-900 dark:text-white">{ticket.subject}</h1>
        <p className="mt-0.5 text-xs text-ink-500 dark:text-ink-400">
          {ticket.category?.name} → {ticket.subcategory?.name}
          {ticket.team ? ` · ${ticket.team.name}` : ' · No team (Triage)'}
          {ticket.requester?.name ? ` · raised by ${ticket.requester.name}` : ''}
          {ticket.requester?.email ? ` (${ticket.requester.email})` : ''}
        </p>
      </div>

      {/* Two-column layout */}
      <div className="flex gap-4 items-start">
        {/* Left: conversation area */}
        <div className="flex-1 min-w-0">
          <Card>
            {/* Tabs */}
            <div className="flex border-b border-ink-100 dark:border-white/5">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`px-5 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${tab === t.key ? 'bg-brand-500 text-white' : 'text-ink-500 dark:text-ink-400 hover:text-ink-800 dark:hover:text-ink-200 hover:bg-ink-50 dark:hover:bg-white/5'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Conversation */}
            {tab === 'conversation' && (
              <>
                {/* Original description */}
                <div className="p-4 border-b border-ink-100 dark:border-white/5">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-8 h-8 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center text-sm font-bold text-brand-700 dark:text-brand-300">
                      {ticket.requester?.name?.[0]?.toUpperCase() || '?'}
                    </span>
                    <div>
                      <span className="text-sm font-semibold text-ink-800 dark:text-ink-200">{ticket.requester?.name || 'Customer'}</span>
                      {ticket.requester?.email && <span className="ml-1.5 text-xs text-ink-400">({ticket.requester.email})</span>}
                      <span className="ml-2 text-xs text-ink-400">{ago(ticket.createdAt)}</span>
                    </div>
                  </div>
                  <div className="text-sm text-ink-700 dark:text-ink-300 prose prose-sm dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: renderHtml(ticket.description) }} />
                  {ticket.fields?.filter((f) => f.value != null && f.value !== '').map((f) => (
                    <div key={f.key} className="mt-2 flex gap-2 text-xs text-ink-500">
                      <span className="font-semibold">{f.label}:</span>
                      <span>{String(f.value)}</span>
                    </div>
                  ))}
                </div>

                {/* Messages */}
                {ticket.messages?.map((msg) => {
                  const isNote = msg.kind === 'NOTE' || msg.kind === 'note'
                  const isSystem = msg.kind === 'SYSTEM'
                  return (
                    <div
                      key={msg.id}
                      className={`p-4 border-b border-ink-100 dark:border-white/5 ${isNote ? 'bg-amber-50 dark:bg-amber-900/10' : isSystem ? 'bg-ink-50 dark:bg-white/2' : ''}`}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${isSystem ? 'bg-ink-200 dark:bg-ink-700 text-ink-500' : isNote ? 'bg-amber-200 dark:bg-amber-800/50 text-amber-700' : 'bg-brand-100 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300'}`}>
                          {isSystem ? '⚙' : msg.author?.[0]?.toUpperCase() || '?'}
                        </span>
                        <div className="flex items-center flex-wrap gap-x-2">
                          <span className="text-sm font-semibold text-ink-800 dark:text-ink-200">
                            {msg.author || (msg.kind === 'msg' ? 'Customer' : 'Agent')}
                          </span>
                          {isNote && <span className="text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 px-1.5 py-0.5 rounded">Internal Note</span>}
                          {isSystem && <span className="text-xs font-bold text-ink-400 bg-ink-100 dark:bg-ink-800 px-1.5 py-0.5 rounded">System</span>}
                          <span className="text-xs text-ink-400">{ago(msg.at)}</span>
                        </div>
                      </div>
                      <div className="text-sm text-ink-700 dark:text-ink-300 prose prose-sm dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: renderHtml(msg.body) }} />
                    </div>
                  )
                })}

                {/* Composer */}
                {isComposerVisible
                  ? <MessageComposer ticketKey={key} perms={perms} onDone={load} />
                  : ticket.status === 'CLOSED' && <div className="p-4 text-sm text-ink-400 text-center">This ticket is closed.</div>
                }
              </>
            )}

            {tab === 'history' && <HistoryTab ticketKey={key} />}
            {tab === 'timelaps' && <TimeLapsTab ticketKey={key} ticket={ticket} />}
          </Card>
        </div>

        {/* Right sidebar */}
        <div className="w-72 shrink-0">
          <WorkSidebar ticket={ticket} onRefresh={load} />
        </div>
      </div>
    </div>
  )
}
