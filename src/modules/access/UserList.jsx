import React, { useEffect, useState } from 'react'
import { Pencil, Trash2, KeyRound, Copy, Check } from 'lucide-react'
import { roleApi, usersApi, tktApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import TableLoadingBar from '../../components/TableLoadingBar'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import Avatar from '../../components/ui/Avatar'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import Pagination from '../../components/ui/Pagination'
import UserForm from './UserForm'
import { APP_MODULES } from '../../constants/modules'

function CopyReveal({ label, value, hint }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard unavailable */ }
  }
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">{label}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <code className="flex-1 truncate rounded-lg border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-900 px-3 py-2.5 text-sm text-ink-800 dark:text-ink-100">{value}</code>
        <Button type="button" variant="secondary" size="sm" icon={copied ? Check : Copy} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
      {hint && <p className="mt-1.5 text-xs text-ink-400 dark:text-ink-500">{hint}</p>}
    </div>
  )
}

export default function UserList() {
  const { user, can, refreshUser } = useAuth()
  const toast = useToast()
  const [roles, setRoles] = useState([])
  const [tktRoles, setTktRoles] = useState([])
  const [tktUserRoles, setTktUserRoles] = useState({}) // userId → roleId
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [credentialReveal, setCredentialReveal] = useState(null)
  const [resetLinkReveal, setResetLinkReveal] = useState(null)
  const [sendingResetFor, setSendingResetFor] = useState(null)
  const [loading, setLoading] = useState(true)

  const roleName = (id) => roles.find((r) => r.id === id)?.name || 'Unassigned'

  const filtered = users.filter((u) => {
    if (!search) return true
    const q = search.toLowerCase()
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || roleName(u.role_id).toLowerCase().includes(q)
  })
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pageData = filtered.slice((page - 1) * pageSize, page * pageSize)

  const refresh = async () => {
    setLoading(true)
    try {
      const [rolesRes, usersRes, tktRolesRes, tktUrRes] = await Promise.all([
        roleApi.list(), usersApi.list(), tktApi.listRoles(), tktApi.allUserRoles(),
      ])
      setRoles(rolesRes.data || [])
      setUsers(usersRes.data || [])
      setTktRoles(tktRolesRes.data || [])
      const urMap = {}
      ;(tktUrRes.data || []).forEach((r) => { urMap[r.user_id] = r.role_id })
      setTktUserRoles(urMap)
      refreshUser?.()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])
  useEffect(() => { setPage(1) }, [search])

  const handleSave = async (data) => {
    if (editing) {
      await usersApi.update(editing.id, data)
      toast.success('User updated.')
    } else {
      const res = await usersApi.create(data)
      toast.success('User created.')
      setCredentialReveal({ name: res.user.name, email: res.user.email, tempPassword: res.tempPassword, emailSent: res.emailSent })
    }
    setFormOpen(false)
    setEditing(null)
    refresh()
  }

  const handleDelete = async () => {
    try {
      if (deleteTarget.id === user?.id) {
        toast.error('You cannot delete your own account.')
        setDeleteTarget(null)
        return
      }
      await usersApi.remove(deleteTarget.id)
      toast.success('User deleted.')
    } catch (err) {
      toast.error(err.message)
    }
    setDeleteTarget(null)
    refresh()
  }

  const handleSendResetLink = async (row) => {
    setSendingResetFor(row.id)
    try {
      const res = await usersApi.sendResetLink(row.id)
      const url = `${window.location.origin}/#/reset-password?token=${res.token}`
      if (res.emailSent) {
        toast.success(`Reset link emailed to ${row.email}.`)
      } else {
        setResetLinkReveal({ name: row.name, email: row.email, url, emailSent: false })
      }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSendingResetFor(null)
    }
  }

  const handleTktRoleChange = async (userId, newRoleId) => {
    try {
      if (newRoleId === '') {
        const oldRoleId = tktUserRoles[userId]
        if (oldRoleId) await tktApi.removeUserRole(oldRoleId, userId)
        setTktUserRoles((prev) => { const next = { ...prev }; delete next[userId]; return next })
      } else {
        await tktApi.setUserRole(newRoleId, userId)
        setTktUserRoles((prev) => ({ ...prev, [userId]: Number(newRoleId) }))
      }
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    { key: 'name', header: 'User', render: (r) => (
      <div className="flex items-center gap-3">
        <Avatar name={r.name} color={r.avatar_color} size={32} />
        <div>
          <p className="font-semibold text-ink-900 dark:text-white">{r.name}</p>
          <p className="text-xs text-ink-400">{r.email}</p>
        </div>
      </div>
    ) },
    { key: 'roleId', header: 'Role', render: (r) => roleName(r.role_id) },
    { key: 'team', header: 'Team' },
    { key: 'tktRole', header: 'Ticket Role', render: (r) => (
      <select
        value={tktUserRoles[r.id] ?? ''}
        onChange={(e) => handleTktRoleChange(r.id, e.target.value)}
        onClick={(e) => e.stopPropagation()}
        className="text-xs rounded-md border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 text-ink-700 dark:text-ink-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-brand-500"
      >
        <option value="">— None —</option>
        {tktRoles.filter((tr) => tr.active).map((tr) => (
          <option key={tr.id} value={tr.id}>{tr.name}</option>
        ))}
      </select>
    ) },
    { key: 'modules', header: 'Modules', render: (r) => {
      const role = roles.find((x) => x.id === r.role_id)
      const n = r.is_root ? APP_MODULES.length : APP_MODULES.filter((m) => role?.privileges?.[m.key]?.view).length
      return `${n} enabled`
    } },
    { key: 'status', header: 'Status', render: (r) => (
      <div className="flex items-center gap-1.5">
        <Badge>{r.status}</Badge>
        {!!r.is_super && <Badge color="red" dot={false}>Super User</Badge>}
        {!!r.is_root && !r.is_super && <Badge color="amber" dot={false}>Root</Badge>}
      </div>
    ) },
    { key: 'actions', header: '', render: (r) => (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {can('access', 'edit') && (
          <button onClick={() => handleSendResetLink(r)} disabled={sendingResetFor === r.id} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-brand-600 dark:text-ink-500 dark:hover:bg-ink-800 disabled:opacity-50" title="Send reset password link"><KeyRound size={15} /></button>
        )}
        {can('access', 'edit') && (
          <button onClick={() => { setEditing(r); setFormOpen(true) }} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-brand-600 dark:text-ink-500 dark:hover:bg-ink-800"><Pencil size={15} /></button>
        )}
        {can('access', 'delete') && !r.is_super && (!r.is_root || user?.isSuper) && r.id !== user?.id && (
          <button onClick={() => setDeleteTarget(r)} className="rounded-md p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600 dark:text-ink-500 dark:hover:bg-rose-500/15"><Trash2 size={15} /></button>
        )}
      </div>
    ) },
  ]

  return (
    <div>
      <ListPageHeader
        title="Users"
        subtitle="Create employees and associate each with a role. Login uses that role’s privileges."
        count={filtered.length}
        onAdd={can('access', 'create') ? () => { setEditing(null); setFormOpen(true) } : undefined}
        addLabel="Create user"
      />
      <Card>
        <TableToolbar search={search} onSearch={setSearch} />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={pageData} emptyTitle="No users yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} onChange={setPage} total={filtered.length} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} />
      </Card>
      {formOpen && (
        <UserForm
          key={editing?.id || 'new'}
          open={formOpen}
          onClose={() => { setFormOpen(false); setEditing(null) }}
          onSubmit={handleSave}
          initial={editing}
          roles={roles}
        />
      )}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete this user?"
        description={`"${deleteTarget?.name}" will no longer be able to sign in.`}
      />
      <Modal
        open={!!credentialReveal}
        onClose={() => setCredentialReveal(null)}
        title="User created"
        subtitle={`Share this temporary password with ${credentialReveal?.name} — it won't be shown again.`}
        footer={<Button onClick={() => setCredentialReveal(null)}>Done</Button>}
      >
        {credentialReveal && (
          <div className="space-y-4">
            <CopyReveal label="Email" value={credentialReveal.email} />
            <CopyReveal
              label="Temporary password"
              value={credentialReveal.tempPassword}
              hint={credentialReveal.emailSent
                ? `Also emailed to ${credentialReveal.email}. They'll be required to set their own password on first login.`
                : "No email service is configured — share this manually. They'll be required to set their own password on first login."}
            />
          </div>
        )}
      </Modal>
      <Modal
        open={!!resetLinkReveal}
        onClose={() => setResetLinkReveal(null)}
        title="Reset link generated"
        subtitle={`Share this link with ${resetLinkReveal?.name} — it expires in 24 hours.`}
        footer={<Button onClick={() => setResetLinkReveal(null)}>Done</Button>}
      >
        {resetLinkReveal && (
          <CopyReveal label="Reset link" value={resetLinkReveal.url} hint="No email service is configured — share this manually." />
        )}
      </Modal>
    </div>
  )
}
