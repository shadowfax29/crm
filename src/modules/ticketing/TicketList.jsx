import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, RefreshCw, Inbox, Ticket, BarChart2, Search } from 'lucide-react'
import { tktApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import NewTicketModal from './NewTicketModal'

const STATUS_COLOR = {
  OPEN: 'blue', PENDING: 'yellow', ANSWERED: 'purple',
  RESOLVED: 'green', CLOSED: 'gray', SPAM: 'red',
}
const PRIORITY_COLOR = { URGENT: 'red', HIGH: 'orange', MEDIUM: 'blue', LOW: 'gray' }

const INBOX_VIEWS = [
  { key: 'all',        label: 'All',          group: 'main' },
  { key: 'new',        label: 'New',          group: 'main' },
  { key: 'unassigned', label: 'Unassigned',   group: 'main' },
  { key: 'unanswered', label: 'Unanswered',   group: 'main' },
  { key: 'assigned',   label: 'Assigned',     group: 'main' },
  { key: 'triage',     label: 'Triage',       group: 'main' },
  { key: 'pending',    label: 'Pending',      group: 'status' },
  { key: 'answered',   label: 'Answered',     group: 'status' },
  { key: 'resolved',   label: 'Resolved',     group: 'status' },
  { key: 'closed',     label: 'Closed',       group: 'status' },
  { key: 'spam',       label: 'Spam',         group: 'status' },
]

const VIEW_DOT = {
  all: 'bg-brand-500', new: 'bg-blue-500', unassigned: 'bg-amber-500',
  unanswered: 'bg-orange-500', assigned: 'bg-green-500', triage: 'bg-purple-500',
  pending: 'bg-yellow-500', answered: 'bg-indigo-500', resolved: 'bg-emerald-500',
  closed: 'bg-ink-400', spam: 'bg-rose-500',
}

function timeAgo(ts) {
  if (!ts) return '—'
  const diff = Date.now() - new Date(ts).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

// Horizontal filter bar — replaces the sidebar
function ViewFilterBar({ view, counts, onSelect }) {
  const main = INBOX_VIEWS.filter((v) => v.group === 'main')
  const status = INBOX_VIEWS.filter((v) => v.group === 'status')

  const Tab = ({ v }) => {
    const isActive = view === v.key
    const count = counts[v.key]
    return (
      <button
        type="button"
        onClick={() => onSelect(v.key)}
        className={`flex items-center gap-1.5 h-9 px-3 text-xs font-bold whitespace-nowrap border-b-2 transition-colors ${
          isActive
            ? 'border-brand-500 text-brand-700 dark:text-brand-300'
            : 'border-transparent text-ink-500 dark:text-ink-400 hover:text-ink-800 dark:hover:text-ink-100 hover:border-ink-300 dark:hover:border-white/20'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${VIEW_DOT[v.key] || 'bg-ink-300'}`} />
        {v.label}
        {count > 0 && (
          <span className={`ml-0.5 rounded-full text-[10px] font-bold px-1.5 py-0.5 leading-none ${
            isActive
              ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300'
              : 'bg-ink-100 dark:bg-white/10 text-ink-500 dark:text-ink-400'
          }`}>
            {count > 999 ? '999+' : count}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="flex items-center gap-0 border-b border-ink-100 dark:border-white/5 overflow-x-auto">
      {main.map((v) => <Tab key={v.key} v={v} />)}
      <span className="mx-2 h-4 w-px bg-ink-200 dark:bg-white/10 shrink-0" />
      {status.map((v) => <Tab key={v.key} v={v} />)}
    </div>
  )
}

export default function TicketList() {
  const { can, user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const isAgent = true  // all ticketing users see inbox; backend scopes to their teams
  const canCreate = true
  const isAdmin = user?.isRoot || (can('tkt_teams', 'edit') && can('tkt_categories', 'edit'))

  const mode = params.get('mode') || 'inbox'
  const view = params.get('view') || 'all'
  const page = parseInt(params.get('page') || '1')
  const q = params.get('q') || ''

  const [tickets, setTickets] = useState([])
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState({})
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)

  const setParam = (key, val) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (val) next.set(key, val)
      else next.delete(key)
      if (key !== 'page') next.delete('page')
      return next
    })
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const fn = mode === 'inbox' ? tktApi.inbox : tktApi.mine
      const p = { page, size: 25, ...(view !== 'all' ? { view } : {}), ...(q ? { q } : {}) }
      const data = await fn(p)
      setTickets(data.response?.tickets || [])
      setTotal(data.response?.total || 0)
      if (data.response?.counts) setCounts(data.response.counts)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [mode, view, page, q])

  useEffect(() => { load() }, [load])

  const cols = [
    {
      key: 'key',
      header: '#',
      render: (row) => <span className="font-mono text-xs font-bold text-orange-500 dark:text-orange-400">{row.key}</span>,
    },
    {
      key: 'subject',
      header: 'Subject',
      render: (row) => (
        <div className="min-w-0">
          <div className="font-medium text-ink-900 dark:text-white truncate">{row.subject}</div>
          <div className="text-xs text-ink-400 dark:text-ink-500 truncate">
            {[row.category, row.requester].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    ...(isAgent ? [{
      key: 'teamagent',
      header: 'Team & Agent',
      render: (row) => (
        <div className="min-w-0">
          <div className="text-xs text-ink-700 dark:text-ink-200 truncate">{row.team || <span className="italic text-ink-400">Triage</span>}</div>
          <div className="text-xs text-ink-400 dark:text-ink-500 truncate">{row.assignee || <span className="italic">unassigned</span>}</div>
        </div>
      ),
    }] : []),
    { key: 'priority', header: 'Priority', render: (row) => <Badge color={PRIORITY_COLOR[row.priority] || 'gray'}>{row.priority}</Badge> },
    { key: 'status', header: 'Status', render: (row) => <Badge color={STATUS_COLOR[row.status] || 'gray'}>{row.status}</Badge> },
    { key: 'updatedAt', header: 'Updated', render: (row) => <span className="text-xs text-ink-500">{timeAgo(row.updatedAt)}</span> },
  ]

  return (
    <div className="tm-bg">
      {/* Page header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">Tickets</h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">
            {mode === 'inbox' ? "Your team's tickets." : 'Tickets you have raised.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAgent && (
            <>
              <button
                type="button"
                onClick={() => setParam('mode', 'inbox')}
                className={`flex items-center gap-1.5 h-8 rounded px-3 text-xs font-bold uppercase tracking-wide border transition-colors ${mode === 'inbox' ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'border-ink-300 dark:border-white/10 text-ink-600 dark:text-ink-400 hover:border-brand-400'}`}
              >
                <Inbox size={13} /> Inbox
              </button>
              <button
                type="button"
                onClick={() => setParam('mode', 'mine')}
                className={`flex items-center gap-1.5 h-8 rounded px-3 text-xs font-bold uppercase tracking-wide border transition-colors ${mode === 'mine' ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'border-ink-300 dark:border-white/10 text-ink-600 dark:text-ink-400 hover:border-brand-400'}`}
              >
                <Ticket size={13} /> Mine
              </button>
            </>
          )}
          {canCreate && <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>New Ticket</Button>}
        </div>
      </div>

      <Card>
        {loading && <div className="h-0.5 w-full bg-brand-500 animate-pulse rounded-t" />}

        {/* Filter tabs (inbox mode only) */}
        {mode === 'inbox' && (
          <ViewFilterBar
            view={view}
            counts={counts}
            onSelect={(v) => setParam('view', v === 'all' ? '' : v)}
          />
        )}

        {/* Search + count row */}
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-ink-100 dark:border-white/5">
          <div className="relative flex-1 max-w-xs">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search tickets…"
              value={q}
              onChange={(e) => setParam('q', e.target.value)}
              className="h-8 w-full rounded border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800/60 pl-8 pr-3 text-xs text-ink-800 dark:text-ink-200 placeholder-ink-400 focus:border-brand-500 focus:outline-none focus:bg-white dark:focus:bg-ink-800 transition-colors"
            />
          </div>
          <span className="text-xs text-ink-400 ml-auto">{total.toLocaleString()} ticket{total !== 1 ? 's' : ''}</span>
        </div>

        {tickets.length > 0 ? (
          <Table
            columns={cols}
            data={tickets}
            keyField="key"
            emptyTitle={loading ? 'Loading…' : 'No tickets found.'}
            onRowClick={(row) => navigate(`/tickets/${row.key}`)}
          />
        ) : (
          !loading && <div className="px-5 py-12 text-center text-sm text-ink-400">No tickets found for this view.</div>
        )}

        <Pagination
          page={page}
          pageCount={Math.max(1, Math.ceil(total / 25))}
          total={total}
          pageSize={25}
          onChange={(p) => setParam('page', p > 1 ? String(p) : '')}
        />
      </Card>

      {creating && (
        <NewTicketModal
          onClose={() => setCreating(false)}
          onCreated={(key) => { setCreating(false); navigate(`/tickets/${key}`) }}
        />
      )}
    </div>
  )
}
