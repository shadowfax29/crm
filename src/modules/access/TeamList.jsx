import React, { useEffect, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { teamApi, usersApi } from '../../api/client'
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
import TeamForm from './TeamForm'
import FormattedText from '../../components/ui/FormattedText'

export default function TeamList() {
  const { can } = useAuth()
  const toast = useToast()
  const [teams, setTeams] = useState([])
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
      const [teamsRes, usersRes] = await Promise.all([teamApi.list(), usersApi.list().catch(() => ({ data: [] }))])
      setTeams(teamsRes.data || [])
      setUsers(usersRes.data || [])
    } catch (e) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])
  useEffect(() => { setPage(1) }, [search])

  const filtered = teams.filter((t) => !search || t.name.toLowerCase().includes(search.toLowerCase()) || t.description?.toLowerCase().includes(search.toLowerCase()))
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pageData = filtered.slice((page - 1) * pageSize, page * pageSize)

  const memberCount = (teamName) => users.filter((u) => u.team === teamName).length

  const handleSave = async (data) => {
    if (editing) await teamApi.update(editing.id, data)
    else await teamApi.create(data)
    toast.success(editing ? 'Team updated.' : 'Team created.')
    setFormOpen(false)
    setEditing(null)
    refresh()
  }

  const handleDelete = async () => {
    try {
      await teamApi.remove(deleteTarget.id)
      toast.success('Team deleted.')
    } catch (err) {
      toast.error(err.message)
    }
    setDeleteTarget(null)
    refresh()
  }

  const columns = [
    { key: 'name', header: 'Team', render: (t) => (
      <div>
        <p className="font-semibold text-ink-900 dark:text-white">{t.name}</p>
        {t.description ? <FormattedText className="text-xs text-ink-400" text={t.description} /> : <p className="text-xs text-ink-400">—</p>}
      </div>
    ) },
    { key: 'users', header: 'Users', render: (t) => memberCount(t.name) },
    { key: 'status', header: 'Status', render: (t) => <Badge>{t.status}</Badge> },
    { key: 'actions', header: '', render: (t) => (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {can('access', 'edit') && (
          <button onClick={() => { setEditing(t); setFormOpen(true) }} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-brand-600 dark:text-ink-500 dark:hover:bg-ink-800" title="Edit"><Pencil size={15} /></button>
        )}
        {can('access', 'delete') && (
          <button onClick={() => setDeleteTarget(t)} className="rounded-md p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600 dark:text-ink-500 dark:hover:bg-rose-500/15" title="Delete"><Trash2 size={15} /></button>
        )}
      </div>
    ) },
  ]

  return (
    <div>
      <ListPageHeader
        title="Teams"
        subtitle="Manage which teams exist across the org — used when creating roles and users"
        count={filtered.length}
        onAdd={can('access', 'create') ? () => { setEditing(null); setFormOpen(true) } : undefined}
        addLabel="Create team"
      />
      <Card>
        <TableToolbar search={search} onSearch={setSearch} />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={pageData} emptyTitle="No teams yet" emptyDescription="Create a team, then use it when creating roles and users." fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} onChange={setPage} total={filtered.length} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} />
      </Card>
      {formOpen && (
        <TeamForm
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
        title="Delete this team?"
        description={`"${deleteTarget?.name}" will be removed. Users or roles assigned to it must be reassigned first.`}
      />
    </div>
  )
}
