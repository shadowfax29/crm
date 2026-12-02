import React, { useEffect, useMemo, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { roleApi, usersApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import TableLoadingBar from '../../components/TableLoadingBar'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import Pagination from '../../components/ui/Pagination'
import RoleForm from './RoleForm'
import { APP_MODULES } from '../../constants/modules'
import FormattedText from '../../components/ui/FormattedText'

export default function RoleList() {
  const { can } = useAuth()
  const toast = useToast()
  const [roles, setRoles] = useState([])
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = async () => {
    setLoading(true)
    try {
      const [rolesRes, usersRes] = await Promise.all([roleApi.list(), usersApi.list().catch(() => ({ data: [] }))])
      setRoles(rolesRes.data || [])
      setUsers(usersRes.data || [])
    } catch (e) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])
  useEffect(() => { setPage(1) }, [search])

  const filtered = roles.filter((r) => !search || r.name.toLowerCase().includes(search.toLowerCase()) || r.description?.toLowerCase().includes(search.toLowerCase()))
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pageData = filtered.slice((page - 1) * pageSize, page * pageSize)

  const assignedCount = (roleId) => users.filter((u) => u.role_id === roleId).length

  const enabledSummary = (priv) => {
    const enabled = APP_MODULES.filter((m) => priv?.[m.key]?.view).map((m) => m.label)
    if (!enabled.length) return 'No modules'
    if (enabled.length === APP_MODULES.length) return 'All modules'
    return `${enabled.length} modules`
  }

  const handleSave = async (data) => {
    if (editing) await roleApi.update(editing.id, data)
    else await roleApi.create(data)
    toast.success(editing ? 'Role updated.' : 'Role created.')
    setFormOpen(false)
    setEditing(null)
    refresh()
  }

  const handleDelete = async () => {
    try {
      if (assignedCount(deleteTarget.id) > 0) {
        toast.error('Reassign users before deleting this role.')
        setDeleteTarget(null)
        return
      }
      await roleApi.remove(deleteTarget.id)
      toast.success('Role deleted.')
    } catch (err) {
      toast.error(err.message)
    }
    setDeleteTarget(null)
    refresh()
  }

  const columns = [
    { key: 'name', header: 'Role', render: (r) => (
      <div>
        <p className="font-semibold text-ink-900 dark:text-white">{r.name}</p>
        {r.description ? <FormattedText className="text-xs text-ink-400" text={r.description} /> : <p className="text-xs text-ink-400">—</p>}
      </div>
    ) },
    { key: 'access', header: 'Access', render: (r) => enabledSummary(r.privileges) },
    { key: 'users', header: 'Users', render: (r) => assignedCount(r.id) },
    { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
    { key: 'system', header: '', render: (r) => r.is_system ? <Badge color="amber" dot={false}>System</Badge> : null },
    { key: 'actions', header: '', render: (r) => (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {can('access', 'edit') && (
          <button onClick={() => { setEditing(r); setFormOpen(true) }} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-brand-600 dark:text-ink-500 dark:hover:bg-ink-800" title="Edit"><Pencil size={15} /></button>
        )}
        {can('access', 'delete') && !r.is_system && (
          <button onClick={() => setDeleteTarget(r)} className="rounded-md p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600 dark:text-ink-500 dark:hover:bg-rose-500/15" title="Delete"><Trash2 size={15} /></button>
        )}
      </div>
    ) },
  ]

  return (
    <div>
      <ListPageHeader
        title="Roles"
        subtitle="Define which modules and CRUD actions a role can use"
        count={filtered.length}
        onAdd={can('access', 'create') ? () => { setEditing(null); setFormOpen(true) } : undefined}
        addLabel="Create role"
      />
      <Card>
        <TableToolbar search={search} onSearch={setSearch} />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={pageData} emptyTitle="No roles yet" emptyDescription="Create a role, then assign it to users." fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} onChange={setPage} total={filtered.length} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} />
      </Card>
      {formOpen && (
        <RoleForm
          key={editing?.id || 'new'}
          open={formOpen}
          onClose={() => { setFormOpen(false); setEditing(null) }}
          onSubmit={handleSave}
          initial={editing}
        />
      )}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete this role?"
        description={`"${deleteTarget?.name}" will be removed. Users assigned to it must be reassigned first.`}
      />
    </div>
  )
}
