import React, { useEffect, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Pagination from '../../components/ui/Pagination'
import Forbidden from '../../pages/Forbidden'
import { authApi } from '../../api/client'

export default function SecurityAdminList() {
  const { user } = useAuth()
  const toast = useToast()
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [loading, setLoading] = useState(true)
  const [togglingId, setTogglingId] = useState(null)

  const canManage = !!(user?.isRoot || user?.isSuper)

  const load = () => {
    setLoading(true)
    authApi.adminList2faUsers()
      .then((res) => setUsers(res.users || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => { if (canManage) load() }, [canManage])
  useEffect(() => { setPage(1) }, [search])

  if (!canManage) return <Forbidden />

  const toggle = async (row) => {
    setTogglingId(row.id)
    try {
      await authApi.adminSetUserTotp(row.id, !row.totpEnabled)
      toast.success(`Two-factor authentication ${!row.totpEnabled ? 'enabled' : 'disabled'} for ${row.name}.`)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setTogglingId(null)
    }
  }

  const filtered = users.filter((u) => !search
    || u.name.toLowerCase().includes(search.toLowerCase())
    || u.email.toLowerCase().includes(search.toLowerCase()))
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pageData = filtered.slice((page - 1) * pageSize, page * pageSize)

  const columns = [
    { key: 'name', header: 'User', render: (r) => (
      <div>
        <p className="font-semibold text-ink-900 dark:text-white">{r.name}{(r.isRoot || r.isSuper) && <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wide text-brand-600 dark:text-brand-400">{r.isSuper ? 'Super' : 'Root'}</span>}</p>
        <p className="text-xs text-ink-400">{r.email}</p>
      </div>
    ) },
    { key: 'team', header: 'Team', render: (r) => r.team || '—' },
    { key: 'title', header: 'Title', render: (r) => r.title || '—' },
    { key: 'setup', header: 'Setup', render: (r) => (
      r.totpSetupCompleted ? <Badge color="slate" dot={false}>Completed</Badge> : <Badge color="amber" dot={false}>Pending</Badge>
    ) },
    { key: 'status', header: '2FA Status', render: (r) => (
      <Badge color={r.totpEnabled ? 'green' : 'slate'}>{r.totpEnabled ? 'Enabled' : 'Disabled'}</Badge>
    ) },
    { key: 'actions', header: '', render: (r) => (
      r.totpSetupCompleted ? (
        <Button
          size="sm"
          variant={r.totpEnabled ? 'danger' : 'secondary'}
          loading={togglingId === r.id}
          onClick={(e) => { e.stopPropagation(); toggle(r) }}
        >
          {r.totpEnabled ? 'Disable' : 'Enable'}
        </Button>
      ) : (
        <span className="text-xs text-ink-400">Awaiting first login</span>
      )
    ) },
  ]

  return (
    <div>
      <ListPageHeader
        title="Two-Factor Authentication"
        subtitle="Root and Super Users can enable or disable 2FA enforcement for any account. 2FA is mandatory for everyone by default."
        count={filtered.length}
      />
      <Card>
        <TableToolbar search={search} onSearch={setSearch} />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={pageData} emptyTitle="No users found" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} onChange={setPage} total={filtered.length} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} />
      </Card>
    </div>
  )
}
