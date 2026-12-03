import React, { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { tktApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'

const STATUS_COLOR  = { OPEN: '#3b82f6', PENDING: '#eab308', ANSWERED: '#a855f7', RESOLVED: '#22c55e', CLOSED: '#6b7280', SPAM: '#ef4444' }
const PRIORITY_COLOR = { URGENT: '#ef4444', HIGH: '#f97316', MEDIUM: '#3b82f6', LOW: '#6b7280' }

function fmt(d) { return d ? String(d).replace('T', ' ').slice(0, 10) : '—' }

// ── Stat box (matches the 4 big boxes in the original) ──────────────────────
function StatBox({ label, value, sub1, sub2, accent = '#ff6a1f' }) {
  return (
    <div className="border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 p-5 flex flex-col gap-1">
      <div className="text-[10px] font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400">{label}</div>
      <div className="text-4xl font-black text-ink-900 dark:text-white leading-none" style={{ color: accent }}>{value ?? '—'}</div>
      {sub1 && <div className="text-xs text-ink-400 mt-1">{sub1}</div>}
      {sub2 && <div className="text-xs text-ink-400">{sub2}</div>}
    </div>
  )
}

// ── Raised-per-day bar chart ──────────────────────────────────────────────────
function PerDayChart({ rows }) {
  if (!rows?.length) return <div className="text-xs text-ink-400 py-6 text-center">No data</div>
  const max = Math.max(...rows.map((r) => r.total), 1)
  return (
    <div className="flex items-end gap-0.5 h-24 overflow-x-auto pb-1">
      {rows.map((r) => {
        const pct = Math.max(4, Math.round((r.total / max) * 100))
        return (
          <div key={r.day} className="flex flex-col items-center gap-0.5 shrink-0" style={{ flex: '1 0 12px', minWidth: 8 }} title={`${r.day}: ${r.total}`}>
            <div className="w-full bg-brand-500 opacity-80 rounded-sm transition-all" style={{ height: `${pct}%` }} />
            <div className="text-[8px] text-ink-400 rotate-90 origin-left hidden sm:block" style={{ width: 20, whiteSpace: 'nowrap' }}>
              {r.day?.slice(5)}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Horizontal bar row ───────────────────────────────────────────────────────
function HBar({ name, total, maxVal, color }) {
  const pct = maxVal > 0 ? Math.round((total / maxVal) * 100) : 0
  return (
    <div className="flex items-center gap-3 py-1.5">
      <div className="w-24 text-xs font-medium text-ink-700 dark:text-ink-200 truncate shrink-0">{name}</div>
      <div className="flex-1 h-4 bg-ink-100 dark:bg-white/5 overflow-hidden">
        <div className="h-full transition-all" style={{ width: `${pct}%`, backgroundColor: color || '#ff6a1f', opacity: 0.75 }} />
      </div>
      <div className="text-xs font-bold text-ink-700 dark:text-ink-200 w-8 text-right shrink-0">{total}</div>
    </div>
  )
}

// ── Table with optional sub-cols ─────────────────────────────────────────────
function DataTable({ title, rows = [], cols }) {
  if (!rows.length) return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-3">{title}</div>
      <div className="text-xs text-ink-400 py-4 text-center">No data</div>
    </div>
  )
  const maxTotal = Math.max(...rows.map((r) => Number(r.total) || 0), 1)
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-2">{title}</div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-ink-100 dark:border-white/10">
            <th className="text-left pb-2 text-[10px] font-bold uppercase tracking-widest text-ink-500">Name</th>
            {cols.map((c) => (
              <th key={c.key} className="text-right pb-2 text-[10px] font-bold uppercase tracking-widest text-ink-500 w-16">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-ink-50 dark:border-white/5">
              <td className="py-2 pr-3">
                <div className="flex items-center gap-2">
                  <span className="text-ink-800 dark:text-ink-200 font-medium truncate max-w-[180px]">{r.name}</span>
                </div>
                <div className="mt-1 h-1.5 bg-ink-100 dark:bg-white/5 w-full">
                  <div className="h-full bg-brand-500 opacity-70" style={{ width: `${Math.round((Number(r.total) / maxTotal) * 100)}%` }} />
                </div>
              </td>
              {cols.map((c) => (
                <td key={c.key} className="py-2 text-right text-ink-600 dark:text-ink-300 font-medium">
                  {c.fmt ? c.fmt(r[c.key]) : (r[c.key] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Quick date presets ────────────────────────────────────────────────────────
function quickRange(label) {
  const now = new Date()
  const to = now.toISOString().slice(0, 10)
  if (label === '7') {
    const f = new Date(now); f.setDate(f.getDate() - 6)
    return { from: f.toISOString().slice(0, 10), to }
  }
  if (label === '30') {
    const f = new Date(now); f.setDate(f.getDate() - 29)
    return { from: f.toISOString().slice(0, 10), to }
  }
  if (label === '90') {
    const f = new Date(now); f.setDate(f.getDate() - 89)
    return { from: f.toISOString().slice(0, 10), to }
  }
  // this month
  return { from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10), to }
}

function fmtMin(min) { if (!min) return '—'; if (min < 60) return `${min}m`; return `${Math.round(min / 60 * 10) / 10}h` }
function fmtH(h)   { return h != null ? `${h}h` : '—' }

// ── Main page ─────────────────────────────────────────────────────────────────
export default function TicketReport() {
  const toast = useToast()
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activePreset, setActivePreset] = useState('30')

  const now = new Date()
  const thirtyAgo = new Date(now); thirtyAgo.setDate(thirtyAgo.getDate() - 29)
  const [filters, setFilters] = useState({
    from: thirtyAgo.toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
    teamId: '', status: '', priority: '', assigneeId: '',
  })

  const load = async (f = filters) => {
    setLoading(true)
    try {
      const r = await tktApi.report(f)
      setReport(r.response)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const setPreset = (key) => {
    setActivePreset(key)
    const range = quickRange(key === 'month' ? 'month' : key)
    const next = { ...filters, ...range }
    setFilters(next)
    load(next)
  }

  const setFilter = (key, val) => setFilters((f) => ({ ...f, [key]: val }))

  const applyFilters = () => load(filters)

  const t = report?.totals || {}

  const PRESETS = [
    { key: '7',     label: '7 Days' },
    { key: '30',    label: '30 Days' },
    { key: '90',    label: '90 Days' },
    { key: 'month', label: 'This Month' },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-ink-900 dark:text-white">Ticket Report</h1>
          <p className="text-sm text-ink-500 mt-1">A consolidated summary of the tickets raised in the period for the teams you can see.</p>
        </div>
        <Button size="sm" variant="secondary" icon={Download}>Download CSV</Button>
      </div>

      {/* Date range + presets */}
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex items-end gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-ink-500 mb-1">From</label>
              <input type="date" value={filters.from}
                onChange={(e) => setFilter('from', e.target.value)}
                className="h-9 px-3 border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 text-sm text-ink-800 dark:text-ink-200 focus:outline-none focus:border-brand-500" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-ink-500 mb-1">To</label>
              <input type="date" value={filters.to}
                onChange={(e) => setFilter('to', e.target.value)}
                className="h-9 px-3 border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 text-sm text-ink-800 dark:text-ink-200 focus:outline-none focus:border-brand-500" />
            </div>
            <div className="flex gap-1">
              {PRESETS.map((p) => (
                <button key={p.key} onClick={() => setPreset(p.key)}
                  className={`h-9 px-3 text-xs font-bold uppercase tracking-wide border transition-colors ${activePreset === p.key ? 'bg-brand-600 text-white border-brand-600' : 'border-ink-200 dark:border-white/10 text-ink-600 dark:text-ink-300 hover:border-brand-400 hover:text-brand-600'}`}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Additional filters */}
          <div className="flex flex-wrap gap-2 items-end">
            {report?.teams?.length > 0 && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-ink-500 mb-1">Team</label>
                <select value={filters.teamId} onChange={(e) => setFilter('teamId', e.target.value)}
                  className="h-9 px-3 border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 text-sm text-ink-800 dark:text-ink-200 focus:outline-none focus:border-brand-500">
                  <option value="">All</option>
                  {report.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-ink-500 mb-1">Status</label>
              <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}
                className="h-9 px-3 border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 text-sm text-ink-800 dark:text-ink-200 focus:outline-none focus:border-brand-500">
                <option value="">All</option>
                {['OPEN','PENDING','RESOLVED','CLOSED','SPAM'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-ink-500 mb-1">Priority</label>
              <select value={filters.priority} onChange={(e) => setFilter('priority', e.target.value)}
                className="h-9 px-3 border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 text-sm text-ink-800 dark:text-ink-200 focus:outline-none focus:border-brand-500">
                <option value="">All</option>
                {['URGENT','HIGH','MEDIUM','LOW'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            {report?.agents?.length > 0 && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-ink-500 mb-1">Agent</label>
                <select value={filters.assigneeId} onChange={(e) => setFilter('assigneeId', e.target.value)}
                  className="h-9 px-3 border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 text-sm text-ink-800 dark:text-ink-200 focus:outline-none focus:border-brand-500">
                  <option value="">All</option>
                  {report.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
            <Button size="sm" loading={loading} onClick={applyFilters}>Apply</Button>
          </div>
        </div>
      </Card>

      {/* 4 big stat boxes */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatBox
          label="Raised"
          value={t.raised}
          sub1={report ? `${report.from} → ${report.to}` : ''}
          sub2={t.avgFirstResponseMin != null ? `Avg first reply: ${fmtMin(t.avgFirstResponseMin)}` : 'Avg first reply: —'}
        />
        <StatBox
          label="Open Now"
          value={t.open}
          sub1={t.unassigned ? `${t.unassigned} unassigned` : 'All assigned'}
          sub2={t.avgResolutionHours != null ? `Avg resolve: ${fmtH(t.avgResolutionHours)}` : 'Avg resolve: —'}
          accent="#3b82f6"
        />
        <StatBox
          label="Resolved or Closed"
          value={(t.resolved || 0) + (t.closed || 0)}
          sub1={`${t.resolvedPercent ?? 0}% resolved`}
          sub2={t.avgResolutionHours != null ? `Avg: ${fmtH(t.avgResolutionHours)}` : undefined}
          accent="#22c55e"
        />
        <StatBox
          label="Spam"
          value={t.spam}
          sub1={`Pending: ${t.pending ?? t.open ?? 0}`}
          accent="#ef4444"
        />
      </div>

      {/* Raised per day chart */}
      <Card className="p-5">
        <div className="text-[10px] font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-4">Raised per day</div>
        {loading ? (
          <div className="h-24 flex items-center justify-center text-xs text-ink-400">Loading…</div>
        ) : (
          <PerDayChart rows={report?.perDay} />
        )}
      </Card>

      {/* By Status + By Priority */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-4">By Status</div>
          {(report?.byStatus || []).map((r) => (
            <HBar key={r.name} name={r.name} total={Number(r.total)} maxVal={t.raised || 1} color={STATUS_COLOR[r.name]} />
          ))}
        </Card>
        <Card className="p-5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-4">By Priority</div>
          {(report?.byPriority || []).map((r) => (
            <HBar key={r.name} name={r.name} total={Number(r.total)} maxVal={t.raised || 1} color={PRIORITY_COLOR[r.name]} />
          ))}
        </Card>
      </div>

      {/* By Team + By Category */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5">
          <DataTable title="By Team" rows={report?.byTeam || []} cols={[
            { key: 'total',       label: 'Total' },
            { key: 'open',        label: 'Open',     fmt: (v) => Number(v) || 0 },
            { key: 'resolved',    label: 'Resolved', fmt: (v) => Number(v) || 0 },
            { key: 'avgReplyMin', label: 'Avg Reply', fmt: fmtMin },
          ]} />
        </Card>
        <Card className="p-5">
          <DataTable title="By Category" rows={report?.byCategory || []} cols={[
            { key: 'total', label: 'Total' },
          ]} />
        </Card>
      </div>

      {/* By Agent + Raised By */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5">
          <DataTable title="By Agent (Assigned)" rows={report?.byAgent || []} cols={[
            { key: 'total',       label: 'Total' },
            { key: 'open',        label: 'Open',     fmt: (v) => Number(v) || 0 },
            { key: 'avgReplyMin', label: 'Avg Reply', fmt: fmtMin },
          ]} />
        </Card>
        <Card className="p-5">
          <DataTable title="Raised By (Top 10)" rows={report?.byRequester || []} cols={[
            { key: 'total', label: 'Total' },
          ]} />
        </Card>
      </div>

      {/* Oldest open tickets */}
      {report?.oldestOpen?.length > 0 && (
        <Card className="p-5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-4">Oldest Open Tickets</div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-ink-100 dark:border-white/10">
                {['Ticket', 'Subject', 'Team', 'Status', 'Age'].map((h) => (
                  <th key={h} className={`pb-2 text-[10px] font-bold uppercase tracking-widest text-ink-500 ${h === 'Subject' ? 'text-left' : 'text-right'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.oldestOpen.map((r) => (
                <tr key={r.key} className="border-b border-ink-50 dark:border-white/5">
                  <td className="py-2 text-brand-600 font-bold">{r.key}</td>
                  <td className="py-2 px-3 text-ink-700 dark:text-ink-200 max-w-xs truncate">{r.subject}</td>
                  <td className="py-2 text-right text-ink-500">{r.team}</td>
                  <td className="py-2 text-right">
                    <span className="px-2 py-0.5 text-[10px] font-bold uppercase" style={{ color: STATUS_COLOR[r.status] || '#6b7280' }}>{r.status}</span>
                  </td>
                  <td className="py-2 text-right font-bold text-rose-500">{r.ageDays}d</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
