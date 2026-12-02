import React, { useEffect, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Eye, Trash2 } from 'lucide-react'
import { accountApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import AccountForm from './AccountForm'
import { formatDate } from '../../utils/date'

const ACCOUNT_STATUSES = ['In Discussion', 'Gone cold', 'Live (Closed Won)', 'Lost']

export default function AccountList() {
  const { user, can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [facets, setFacets] = useState({ accountTypes: [] })
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [accountType, setAccountType] = useState('')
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
      if (accountType) params.accountType = accountType
      const res = await accountApi.list(params)
      setRows(res.data || [])
      setTotal(res.total || 0)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
      if (res.facets) setFacets(res.facets)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(1) }, [status, accountType])

  const handleCreate = async (data) => {
    await accountApi.create(data)
    toast.success(`Account "${data.accountName}" created.`)
    setFormOpen(false)
    load(1)
  }

  const handleDelete = async () => {
    try {
      await accountApi.remove(deleteTarget.id)
      toast.success('Account deleted.')
      setDeleteTarget(null)
      load()
    } catch (err) {
      toast.error(err.message)
      setDeleteTarget(null)
    }
  }

  const columns = [
    { key: 'account_name', header: 'Account', render: (r) => (
      <p className="font-semibold text-ink-900 dark:text-white">{r.account_name}</p>
    ) },
    { key: 'id', header: 'Account ID', render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.id}</span> },
    { key: 'website', header: 'Website', render: (r) => r.website || '—' },
    { key: 'account_type', header: 'Type', render: (r) => r.account_type || '—' },
    { key: 'country', header: 'Country', render: (r) => r.country || '—' },
    { key: 'account_owner', header: 'Owner', render: (r) => r.account_owner || '—' },
    { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
    { key: 'created_at', header: 'Created', render: (r) => formatDate(r.created_at) },
    { key: 'created_by_name', header: 'Created by', render: (r) => r.created_by_name || '—' },
    { key: 'actions', header: '', render: (r) => (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => navigate(`/accounts/${r.id}`)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600 dark:hover:text-brand-400"><Eye size={15} /></button>
        {can('accounts', 'delete') && (
        <button onClick={() => setDeleteTarget(r)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"><Trash2 size={15} /></button>
        )}
      </div>
    ) },
  ]

  return (
    <div>
      <ListPageHeader
        title="Accounts" subtitle="Publishers, clients and business organizations"
        count={total} onApply={() => load(1)}
        filters={[
          { key: 'status', label: 'Status', value: status, options: ACCOUNT_STATUSES, onChange: (v) => setStatus(v) },
          { key: 'type', label: 'Type', value: accountType, options: facets.accountTypes, onChange: (v) => setAccountType(v) },
        ]}
        onAdd={can('accounts', 'create') ? () => setFormOpen(true) : undefined} addLabel="Add Account"
      />
      <Card>
        <TableToolbar search={search} onSearch={setSearch} onApply={() => load(1)} />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={rows} onRowClick={(r) => navigate(`/accounts/${r.id}`)} emptyTitle="No accounts found" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} onChange={(p) => load(p)} total={total} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <AccountForm open={formOpen} onClose={() => setFormOpen(false)} onSubmit={handleCreate} user={user} />
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete} title="Delete this account?" description={`"${deleteTarget?.account_name}" will be permanently removed.`} />
    </div>
  )
}
