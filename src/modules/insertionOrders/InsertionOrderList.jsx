import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, Trash2 } from 'lucide-react'
import { insertionOrderApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import TableLoadingBar from '../../components/TableLoadingBar'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import InsertionOrderForm from './InsertionOrderForm'
import { formatDate } from '../../utils/date'
import { IO_STATUSES } from '../../constants/options'
import { withOwnerColumn } from '../../components/ownerColumn'

export default function InsertionOrderList() {
  const { user, can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setLoading(true)
    try {
      const params = { page: p, pageSize: size }
      if (search) params.q = search
      if (status) params.status = status
      const res = await insertionOrderApi.list(params)
      setRows(res.data || [])
      setTotal(res.total || 0)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(1) }, [status])

  const handleCreate = async (data) => {
    const io = await insertionOrderApi.create(data)
    toast.success(`Insertion Order "${io.insertionOrder.id}" created.`)
    setFormOpen(false)
    load(1)
  }
  const handleDelete = async () => {
    try {
      await insertionOrderApi.remove(deleteTarget.id)
      toast.success('Insertion order deleted.')
      setDeleteTarget(null)
      load()
    } catch (err) {
      toast.error(err.message)
      setDeleteTarget(null)
    }
  }

  const columns = withOwnerColumn([
    { key: 'id', header: 'IO ID', render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.id}</span> },
    { key: 'account_name', header: 'Account', render: (r) => r.account_name || '—' },
    { key: 'version', header: 'Version' },
    { key: 'offered_solution', header: 'Solution' },
    { key: 'flight_start_date', header: 'Flight Dates', render: (r) => `${formatDate(r.flight_start_date)} – ${formatDate(r.flight_end_date)}` },
    { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
    { key: 'actions', header: '', render: (r) => (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => navigate(`/insertion-orders/${r.id}`)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600 dark:hover:text-brand-400"><Eye size={15} /></button>
        {can('insertionOrders', 'delete') && (
        <button onClick={() => setDeleteTarget(r)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"><Trash2 size={15} /></button>
        )}
      </div>
    ) },
  ], user?.isRoot)

  return (
    <div>
      <ListPageHeader
        title="Insertion Orders" subtitle="Commercial / order relationship with the publisher"
        count={total}
        filters={[{ key: 'status', label: 'Status', value: status, options: IO_STATUSES, onChange: (v) => { setStatus(v); setPage(1) } }]}
        onAdd={can('insertionOrders', 'create') ? () => setFormOpen(true) : undefined} addLabel="Add Insertion Order"
      />
      <Card>
        <TableToolbar search={search} onSearch={setSearch} onApply={() => load(1)} />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={rows} onRowClick={(r) => navigate(`/insertion-orders/${r.id}`)} emptyTitle="No insertion orders found" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} onChange={(p) => load(p)} total={total} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <InsertionOrderForm open={formOpen} onClose={() => setFormOpen(false)} onSubmit={handleCreate} user={user} />
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete} title="Delete this insertion order?" description={`"${deleteTarget?.id}" will be permanently removed.`} />
    </div>
  )
}
