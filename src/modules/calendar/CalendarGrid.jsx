import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus, List, LayoutGrid } from 'lucide-react'
import { meetingApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import TableLoadingBar from '../../components/TableLoadingBar'
import { Card, CardHeader } from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import MeetingForm from '../meetings/MeetingForm'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const pad2 = (n) => String(n).padStart(2, '0')
const toDateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const startOfWeek = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - x.getDay()); return x }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }

const STATUS_PILL = {
  Scheduled: 'border-l-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
  Completed: 'border-l-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  Cancelled: 'border-l-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  Rescheduled: 'border-l-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
}
const DEFAULT_PILL = 'border-l-ink-400 bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300'

/** Builds the exact set of weeks (5 or 6 rows of 7 days) needed to fully
 * cover `month`, including the leading/trailing days from adjacent months
 * that share those weeks — same shape a normal month-grid calendar uses. */
function buildMonthGrid(year, month) {
  const firstOfMonth = new Date(year, month, 1)
  const startOffset = firstOfMonth.getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7
  const gridStart = new Date(year, month, 1 - startOffset)
  const days = []
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)
    days.push(d)
  }
  const weeks = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  return weeks
}

/**
 * Embeddable month-grid calendar — the top half of the merged Meetings page
 * (see MeetingList.jsx). Owns its own data fetch (scoped to the visible
 * month) and its own "quick add" MeetingForm instance, independent of the
 * scheduled-meetings table below it; `onChanged` lets the parent refresh
 * that table when a meeting is created here so the two halves stay in sync.
 */
export default function CalendarGrid({ onChanged }) {
  const { can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const today = new Date()
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const [meetings, setMeetings] = useState([])
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState('grid')
  // 'day' | 'week' | 'month' — the period this calendar is currently
  // scoped to. 'grid'/'list' (viewMode above) only applies within 'month';
  // day/week always render as a list, there's no grid layout for those.
  const [period, setPeriod] = useState('month')
  const [dayModal, setDayModal] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formDefaultDate, setFormDefaultDate] = useState('')

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const weeks = useMemo(() => buildMonthGrid(year, month), [year, month])
  const gridStart = weeks[0][0]
  const gridEnd = weeks[weeks.length - 1][6]
  const todayKey = toDateStr(today)

  // The actual date range fetched/displayed, scoped to whichever period is
  // active — month keeps the full padded grid (leading/trailing days from
  // adjacent months included, same as before); day/week are exact.
  const { rangeStart, rangeEnd, periodLabel } = useMemo(() => {
    if (period === 'day') {
      return { rangeStart: cursor, rangeEnd: cursor, periodLabel: cursor.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) }
    }
    if (period === 'week') {
      const start = startOfWeek(cursor)
      const end = addDays(start, 6)
      const label = `${start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} – ${end.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`
      return { rangeStart: start, rangeEnd: end, periodLabel: label }
    }
    return { rangeStart: gridStart, rangeEnd: gridEnd, periodLabel: `${MONTH_NAMES[month]} ${year}` }
  }, [period, cursor, gridStart, gridEnd, month, year])

  const load = async () => {
    setLoading(true)
    try {
      let all = []
      let page = 1
      let pageCount = 1
      do {
        const res = await meetingApi.list({ from: toDateStr(rangeStart), to: toDateStr(rangeEnd), pageSize: 100, page })
        all = all.concat(res.data || [])
        pageCount = res.pageCount || 1
        page += 1
      } while (page <= pageCount)
      setMeetings(all)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [period, rangeStart.getTime(), rangeEnd.getTime()])

  const meetingsByDay = useMemo(() => {
    const map = {}
    for (const m of meetings) {
      const key = String(m.date_time || '').slice(0, 10)
      if (!key) continue
      if (!map[key]) map[key] = []
      map[key].push(m)
    }
    for (const key of Object.keys(map)) map[key].sort((a, b) => a.date_time.localeCompare(b.date_time))
    return map
  }, [meetings])

  const monthMeetingCount = useMemo(() => {
    const monthPrefix = `${year}-${pad2(month + 1)}`
    return meetings.filter((m) => String(m.date_time || '').startsWith(monthPrefix)).length
  }, [meetings, year, month])
  // Month's fetch range pads in a few leading/trailing days from adjacent
  // months (to fill the grid), so it needs the prefix filter above; day/week
  // fetch exactly their own range, nothing to filter out.
  const periodMeetingCount = period === 'month' ? monthMeetingCount : meetings.length

  const goToPeriod = (delta) => {
    if (period === 'month') { setCursor(new Date(year, month + delta, 1)); return }
    if (period === 'week') { setCursor(addDays(cursor, delta * 7)); return }
    setCursor(addDays(cursor, delta))
  }
  const goToday = () => {
    const t = new Date()
    setCursor(period === 'month' ? new Date(t.getFullYear(), t.getMonth(), 1) : new Date(t.getFullYear(), t.getMonth(), t.getDate()))
  }

  const openCreate = (dateKey) => {
    setFormDefaultDate(dateKey ? `${dateKey}T10:00` : '')
    setDayModal(null)
    setFormOpen(true)
  }

  const handleCreate = async (data, opts = {}) => {
    try {
      await meetingApi.create(data)
      toast.success(`Meeting "${data.title}" scheduled.`)
      if (!opts.keepOpen) setFormOpen(false)
      await load()
      onChanged?.()
      return true
    } catch (err) {
      toast.error(err.message)
      return false
    }
  }

  const canCreate = can('meetings', 'create')

  return (
    <div className="mb-6">
      <Card>
        <CardHeader
          title="Calendar"
          subtitle={`${periodMeetingCount} meeting${periodMeetingCount === 1 ? '' : 's'} ${period === 'day' ? 'on this day' : `this ${period}`} — click a day to view it, or the + to schedule one`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 dark:border-white/10 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => goToPeriod(-1)} className="rounded-md p-1.5 text-ink-500 hover:bg-ink-100 dark:text-ink-400 dark:hover:bg-ink-800"><ChevronLeft size={17} /></button>
              <button type="button" onClick={() => goToPeriod(1)} className="rounded-md p-1.5 text-ink-500 hover:bg-ink-100 dark:text-ink-400 dark:hover:bg-ink-800"><ChevronRight size={17} /></button>
            </div>
            <h2 className="text-lg font-bold text-ink-900 dark:text-white">{periodLabel}</h2>
            <Button size="sm" variant="secondary" onClick={goToday}>Today</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-md border border-ink-200 dark:border-white/10 p-0.5">
              {['day', 'week', 'month'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold capitalize ${period === p ? 'bg-brand-600 text-white' : 'text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800'}`}
                >
                  {p}
                </button>
              ))}
            </div>
            {period === 'month' && (
              <div className="flex items-center gap-1 rounded-md border border-ink-200 dark:border-white/10 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`rounded p-1.5 ${viewMode === 'grid' ? 'bg-brand-600 text-white' : 'text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800'}`}
                  title="Month grid"
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`rounded p-1.5 ${viewMode === 'list' ? 'bg-brand-600 text-white' : 'text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800'}`}
                  title="List view"
                >
                  <List size={15} />
                </button>
              </div>
            )}
          </div>
        </div>

        <TableLoadingBar loading={loading} />
        {period === 'month' && viewMode === 'grid' ? (
          <div className="overflow-x-auto">
            <div className="min-w-[800px]">
              <div className="grid grid-cols-7 border-b border-ink-100 dark:border-white/10">
                {WEEKDAYS.map((d) => (
                  <div key={d} className="px-2 py-2 text-center text-[11px] font-bold uppercase tracking-widest text-ink-400 dark:text-ink-500">{d}</div>
                ))}
              </div>
              {weeks.map((week, wi) => (
                <div key={wi} className="grid grid-cols-7 border-b border-ink-100 dark:border-white/10 last:border-b-0">
                  {week.map((d) => {
                    const key = toDateStr(d)
                    const inMonth = d.getMonth() === month
                    const isToday = key === todayKey
                    const dayEvents = meetingsByDay[key] || []
                    const visible = dayEvents.slice(0, 3)
                    const overflow = dayEvents.length - visible.length
                    return (
                      <div
                        key={key}
                        className={`group relative min-h-[110px] border-r border-ink-100 dark:border-white/10 last:border-r-0 p-1.5 ${inMonth ? '' : 'bg-ink-50/50 dark:bg-ink-900/30'}`}
                      >
                        <div className="flex items-center justify-between px-0.5">
                          <button
                            type="button"
                            onClick={() => setDayModal({ key, date: d, events: dayEvents })}
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                              isToday ? 'bg-brand-600 text-white' : inMonth ? 'text-ink-700 dark:text-ink-200 hover:bg-ink-200 dark:hover:bg-ink-700' : 'text-ink-300 dark:text-ink-600 hover:bg-ink-200 dark:hover:bg-ink-700'
                            }`}
                          >
                            {d.getDate()}
                          </button>
                          {canCreate && (
                            <button
                              type="button"
                              onClick={() => openCreate(key)}
                              title="Add meeting"
                              aria-label={`Add meeting on ${key}`}
                              className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white opacity-0 shadow-sm transition-opacity hover:bg-brand-700 focus-visible:opacity-100 group-hover:opacity-100"
                            >
                              <Plus size={12} strokeWidth={2.5} />
                            </button>
                          )}
                        </div>
                        <div className="mt-1 space-y-1">
                          {visible.map((m) => (
                            <button
                              type="button"
                              key={m.id}
                              onClick={() => navigate(`/meetings/${m.id}`)}
                              className={`block w-full truncate rounded border-l-2 px-1.5 py-0.5 text-left text-[11px] font-medium ${STATUS_PILL[m.status] || DEFAULT_PILL}`}
                              title={`${m.title} — ${m.date_time.slice(11, 16)}`}
                            >
                              {m.date_time.slice(11, 16)} {m.title}
                            </button>
                          ))}
                          {overflow > 0 && (
                            <button
                              type="button"
                              onClick={() => setDayModal({ key, date: d, events: dayEvents })}
                              className="block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-semibold text-brand-600 hover:underline dark:text-brand-400"
                            >
                              +{overflow} more
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-ink-100 dark:divide-white/10">
            {Object.keys(meetingsByDay).length === 0 && (
              <p className="p-6 text-sm text-ink-500">No meetings scheduled {period === 'day' ? 'on' : period === 'week' ? 'in the week of' : 'in'} {periodLabel}.</p>
            )}
            {Object.keys(meetingsByDay).sort().map((key) => (
              <div key={key} className="px-4 py-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-widest text-ink-400 dark:text-ink-500">
                  {new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                </p>
                <div className="space-y-1.5">
                  {meetingsByDay[key].map((m) => (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => navigate(`/meetings/${m.id}`)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-ink-100 dark:border-white/10 px-3 py-2 text-left hover:border-brand-300 dark:hover:border-brand-500/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink-900 dark:text-white">{m.title}</p>
                        <p className="truncate text-xs text-ink-500 dark:text-ink-400">{m.lead_name || '—'} {m.assignee_names ? `· ${m.assignee_names}` : ''}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-secondary text-xs text-ink-500 dark:text-ink-400">{m.date_time.slice(11, 16)}</span>
                        <Badge>{m.status}</Badge>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={!!dayModal}
        onClose={() => setDayModal(null)}
        title={dayModal ? dayModal.date.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) : ''}
        subtitle={`${dayModal?.events.length || 0} meetings`}
        footer={canCreate && dayModal ? <Button icon={Plus} onClick={() => openCreate(dayModal.key)}>Add Meeting on this Day</Button> : null}
      >
        <div className="space-y-1.5">
          {dayModal?.events.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => navigate(`/meetings/${m.id}`)}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-ink-100 dark:border-white/10 px-3 py-2 text-left hover:border-brand-300 dark:hover:border-brand-500/40"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink-900 dark:text-white">{m.title}</p>
                <p className="truncate text-xs text-ink-500 dark:text-ink-400">{m.lead_name || '—'} {m.assignee_names ? `· ${m.assignee_names}` : ''}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-secondary text-xs text-ink-500 dark:text-ink-400">{m.date_time.slice(11, 16)}</span>
                <Badge>{m.status}</Badge>
              </div>
            </button>
          ))}
        </div>
      </Modal>

      <MeetingForm open={formOpen} onClose={() => setFormOpen(false)} onSubmit={handleCreate} defaultDateTime={formDefaultDate} />
    </div>
  )
}
