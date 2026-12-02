import React, { useEffect, useMemo, useRef, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Eye, Trash2 } from 'lucide-react'
import { leadApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import ColumnPicker, { useColumnVisibility } from '../../components/ColumnPicker'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import LeadForm from './LeadForm'
import { formatDate } from '../../utils/date'
import { LEAD_CHANNELS, LEAD_CHANNEL_COLORS } from '../../constants/options'

const LEAD_STATUSES = ['Lead - Assigned', 'In-discussion', 'Gone Cold', 'Lost', 'Junk', 'Not Qualified', 'Reassigned', 'Converted', 'ReOpened']

export default function LeadList() {
  const { can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [facets, setFacets] = useState({ tiers: [], bdrs: [] })
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [tier, setTier] = useState('')
  const [channel, setChannel] = useState('')
  const [bdrId, setBdrId] = useState('')
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [formOpen, setFormOpen] = useState(false)

  const submitCreate = async (form) => {
    try {
      const res = await leadApi.create(form)
      toast.success(`Lead "${res.lead.seller_name}" created.`)
      setFormOpen(false)
      await load(1)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const removeRow = async () => {
    try {
      await leadApi.remove(deleteTarget.id)
      toast.success('Lead deleted.')
      setDeleteTarget(null)
      await load()
    } catch (err) {
      toast.error(err.message)
      setDeleteTarget(null)
    }
  }

  const allColumns = useMemo(() => [
    { key: 'seller_name', header: 'Company / Publisher', main: true, render: (r) => (
      <p className="font-semibold text-ink-900 dark:text-white">{r.seller_name || r.company_seller}</p>
    ) },
    { key: 'tier', header: 'Tier', main: true, render: (r) => r.tier || '—' },
    { key: 'channel', header: 'Lead Type', main: true, render: (r) => (
      r.channel ? <Badge color={LEAD_CHANNEL_COLORS[r.channel] || 'slate'}>{r.channel}</Badge> : '—'
    ) },
    { key: 'status', header: 'Status', main: true, render: (r) => <Badge>{r.status}</Badge> },
    { key: 'id', header: 'Lead ID', main: true, render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.id}</span> },
    { key: 'assigned_to_name', header: 'Assigned to', main: true, render: (r) => (
      r.assigned_to_name ? `${r.assigned_to_name}${r.assigned_team ? ` · ${r.assigned_team}` : ''}` : '—'
    ) },
    { key: 'created_at', header: 'Created', main: false, render: (r) => formatDate(r.created_at) },
    { key: 'created_by_name', header: 'Lead Owner', main: false, render: (r) => r.created_by_name || '—' },
    { key: 'publisher_country', header: 'Country', main: false, render: (r) => r.publisher_country || '—' },
    { key: 'company_id', header: 'Company ID', main: false, render: (r) => (
      r.company_id ? (
        <button type="button" className="text-xs text-brand-600 hover:underline" onClick={(e) => { e.stopPropagation(); navigate(`/companies/${r.company_id}`) }}>
          {r.company_id}
        </button>
      ) : '—'
    ) },
    { key: 'actions', header: '', main: true, render: (r) => (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => navigate(`/leads/${r.id}`)} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800" title="View">
          <Eye size={15} />
        </button>
        {can('leads', 'delete') && (
          <button type="button" onClick={() => setDeleteTarget(r)} className="rounded-md p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600 dark:text-ink-500 dark:hover:bg-rose-500/15" title="Delete">
            <Trash2 size={15} />
          </button>
        )}
      </div>
    ) },
  ], [navigate, can])

  const { visibleColumns, extra, toggle, selectAll, clearAll, allColumns: cols } = useColumnVisibility('leads', allColumns)

  const requestSeq = useRef(0)

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    const seq = ++requestSeq.current
    setLoading(true)
    try {
      const params = { page: p, pageSize: size }
      if (search) params.q = search
      if (status) params.status = status
      if (tier) params.tier = tier
      if (channel) params.channel = channel
      if (bdrId) params.bdrId = bdrId
      const res = await leadApi.list(params)
      if (seq !== requestSeq.current) return
      setRows(res.data || [])
      setTotal(res.total || 0)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
      if (res.facets) setFacets(res.facets)
    } catch (err) {
      if (seq !== requestSeq.current) return
      toast.error(err.message)
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }

  useEffect(() => { load(1) }, [status, tier, channel, bdrId])

  return (
    <div>
      <ListPageHeader
        title="Leads"
        subtitle="Potential publishers/clients before they become active business relationships."
        count={total}
        onAdd={can('leads', 'create') ? () => setFormOpen(true) : undefined}
        addLabel="Add Lead"
        onApply={() => load(1)}
        filters={[
          { key: 'status', label: 'Status', value: status, options: LEAD_STATUSES, onChange: (v) => setStatus(v) },
          {
            key: 'tier',
            label: 'Tier',
            value: tier,
            options: [{ value: '__blank__', label: '(Blank)' }, ...facets.tiers],
            onChange: (v) => setTier(v),
          },
          { key: 'channel', label: 'Lead Type', value: channel, options: LEAD_CHANNELS, onChange: (v) => setChannel(v) },
          {
            key: 'bdr',
            label: 'BDR (Lead Owner)',
            value: bdrId,
            options: (facets.bdrs || []).map((u) => ({ value: u.id, label: u.name })),
            onChange: (v) => setBdrId(v),
          },
        ]}
      />
      <Card>
        <TableToolbar
          search={search}
          onSearch={setSearch}
          onApply={() => load(1)}
          right={(
            <>
              <ColumnPicker allColumns={cols} extra={extra} toggle={toggle} selectAll={selectAll} clearAll={clearAll} />
              <Button variant="secondary" onClick={() => load()}>Refresh</Button>
            </>
          )}
        />
        <TableLoadingBar loading={loading} />
        <Table columns={visibleColumns} data={rows} onRowClick={(r) => navigate(`/leads/${r.id}`)} emptyTitle="No leads yet — use Convert to Lead on a Company" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} onChange={(p) => load(p)} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removeRow}
        title="Delete this lead?"
        description={`"${deleteTarget?.seller_name}" will be permanently removed.`}
      />
      <LeadForm open={formOpen} onClose={() => setFormOpen(false)} onSubmit={submitCreate} />
    </div>
  )
}
