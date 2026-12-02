import React, { useEffect, useRef, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Eye, Trash2, LayoutGrid, List as ListIcon, Search, X } from 'lucide-react'
import { dealApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import DealForm from './DealForm'
import DealKanban from './DealKanban'
import { formatDate } from '../../utils/date'
import { DEAL_TYPES } from '../../constants/options'

const DEAL_STAGES = ['Lead - Assigned', 'In-discussion', 'Won', 'Gone Cold', 'Lost', 'Reassigned']

export default function DealList() {
  const { user, can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [view, setView] = useState('kanban')
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [facets, setFacets] = useState({ dealTypes: [] })
  const [search, setSearch] = useState('')
  const [stage, setStage] = useState('')
  const [dealType, setDealType] = useState('')
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setLoading(true)
    try {
      const params = { page: p, pageSize: view === 'kanban' ? 500 : size }
      if (search) params.q = search
      if (stage) params.stage = stage
      if (dealType) params.dealType = dealType
      const res = await dealApi.list(params)
      setRows(res.data || [])
      setTotal(res.total || 0)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize && view !== 'kanban') setPageSize(res.pageSize)
      if (res.facets) setFacets(res.facets)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(1) }, [stage, dealType, view])

  // Auto-reload exactly when `search` transitions to '' (backspace/clear
  // button) — calling load(1) inline right inside the onChange/onClick
  // handler below would still be using THAT render's stale `search` closure
  // (state hasn't committed yet), re-sending the just-cleared query text.
  // An effect keyed on `search` only fires after the state update lands.
  const prevSearch = useRef(search)
  useEffect(() => {
    if (prevSearch.current !== '' && search === '') load(1)
    prevSearch.current = search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  const handleCreate = async (data) => {
    await dealApi.create(data)
    toast.success(`Deal "${data.dealName}" created.`)
    setFormOpen(false)
    load(1)
  }
  const handleDelete = async () => {
    try {
      await dealApi.remove(deleteTarget.id)
      toast.success('Deal deleted.')
      setDeleteTarget(null)
      load()
    } catch (err) {
      toast.error(err.message)
      setDeleteTarget(null)
    }
  }
  const handleStageChange = async (deal, newStage) => {
    try {
      await dealApi.update(deal.id, {
        dealName: deal.deal_name, primaryContactId: deal.primary_contact_id, dealOwnerName: deal.deal_owner_name,
        dealType: deal.deal_type, tapmindSolution: deal.tapmind_solution, currentMrr: deal.current_mrr,
        notes: deal.notes, stage: newStage,
      })
      toast.info(`Stage updated to ${newStage}.`)
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const columns = [
    { key: 'deal_name', header: 'Deal', render: (r) => (
      <p className="font-semibold text-ink-900 dark:text-white">{r.deal_name}</p>
    ) },
    { key: 'id', header: 'Deal ID', render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.id}</span> },
    { key: 'account_name', header: 'Account', render: (r) => r.account_name || '—' },
    { key: 'deal_type', header: 'Type', render: (r) => r.deal_type || '—' },
    { key: 'tapmind_solution', header: 'Solution', render: (r) => r.tapmind_solution || '—' },
    { key: 'stage', header: 'Stage', render: (r) => <Badge>{r.stage}</Badge> },
    { key: 'current_mrr', header: 'MRR', render: (r) => r.current_mrr || '—' },
    { key: 'created_at', header: 'Created', render: (r) => formatDate(r.created_at) },
    { key: 'actions', header: '', render: (r) => (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => navigate(`/deals/${r.id}`)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600 dark:hover:text-brand-400"><Eye size={15} /></button>
        {can('deals', 'delete') && (
        <button onClick={() => setDeleteTarget(r)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"><Trash2 size={15} /></button>
        )}
      </div>
    ) },
  ]

  return (
    <div className="tm-bg tm-bg--proposal">
      <ListPageHeader
        title="Deals" subtitle="Commercial opportunities with publishers"
        count={total} onApply={() => load(1)}
        filters={[
          { key: 'stage', label: 'Stage', value: stage, options: DEAL_STAGES, onChange: (v) => setStage(v) },
          { key: 'dealType', label: 'Type', value: dealType, options: facets.dealTypes?.length ? facets.dealTypes : DEAL_TYPES, onChange: (v) => setDealType(v) },
        ]}
        onAdd={can('deals', 'create') ? () => setFormOpen(true) : undefined} addLabel="Add Deal"
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 p-1">
          <button onClick={() => setView('kanban')} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${view === 'kanban' ? 'bg-brand-600 text-white' : 'text-ink-500 dark:text-ink-400 hover:bg-ink-50 dark:hover:bg-ink-800'}`}>
            <LayoutGrid size={13} /> Kanban
          </button>
          <button onClick={() => setView('table')} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${view === 'table' ? 'bg-brand-600 text-white' : 'text-ink-500 dark:text-ink-400 hover:bg-ink-50 dark:hover:bg-ink-800'}`}>
            <ListIcon size={13} /> Table
          </button>
        </div>
        <div className="relative min-w-[200px] max-w-sm flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 dark:text-ink-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load(1)}
            aria-label="Search deals"
            className="h-10 w-full rounded-xl border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-900 pl-9 pr-8 text-sm transition-colors focus-ring focus:border-brand-500 dark:focus:border-brand-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:text-ink-500 dark:hover:bg-ink-800 dark:hover:text-ink-200"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {view === 'kanban' ? (
        loading ? <p className="p-6 text-sm text-ink-500">Loading…</p> : (
          <DealKanban deals={rows} onStageChange={handleStageChange} canEdit={can('deals', 'edit')} />
        )
      ) : (
        <Card>
          <TableLoadingBar loading={loading} />
          <Table columns={columns} data={rows} onRowClick={(r) => navigate(`/deals/${r.id}`)} emptyTitle="No deals found" fixedHeight visibleRows={10} />
          <Pagination page={page} pageCount={pageCount} onChange={(p) => load(p)} total={total} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
        </Card>
      )}

      <DealForm open={formOpen} onClose={() => setFormOpen(false)} onSubmit={handleCreate} user={user} />
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete} title="Delete this deal?" description={`"${deleteTarget?.deal_name}" will be permanently removed.`} />
    </div>
  )
}
