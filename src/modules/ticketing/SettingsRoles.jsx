import React, { useEffect, useRef, useState } from 'react'
import { Plus, Pencil, Trash2, X, Search, Shield, Users, ChevronRight } from 'lucide-react'
import { createPortal } from 'react-dom'
import { tktApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'

// Permission modules with which actions make sense for each
const PERM_MODULES = [
  {
    group: 'Ticketing',
    items: [
      { key: 'tkt_new',        label: 'New Ticket',       desc: "The 'New ticket' button: raise a ticket",          actions: ['view', 'create'] },
      { key: 'tkt_my',         label: 'Raised by me',     desc: 'Open the tickets you raised, reply and reopen',    actions: ['view', 'create', 'edit'] },
      { key: 'tkt_inbox',      label: 'Tickets',          desc: "The ticket lists of your teams; Edit lets you assign, reply and change status", actions: ['view', 'edit'] },
      { key: 'tkt_report',     label: 'Ticket Report',    desc: 'The Report page: totals, averages and breakdowns',  actions: ['view'] },
      { key: 'tkt_teams',      label: 'Teams',            desc: 'Create teams, choose their lead and members',       actions: ['view', 'edit'] },
      { key: 'tkt_categories', label: 'Ticket categories',desc: 'Create and manage ticket categories and types',     actions: ['view', 'edit'] },
      { key: 'tkt_roles',      label: 'Roles',            desc: 'Manage ticketing roles and assign them to users',   actions: ['view', 'edit'] },
    ],
  },
]

function countPerms(permissions) {
  let n = 0
  for (const mod of Object.values(permissions || {}))
    for (const v of Object.values(mod)) if (v) n++
  return n
}

// ── Edit Role Panel ───────────────────────────────────────────────────────────

function EditRolePanel({ role, onClose, onSaved }) {
  const toast = useToast()
  const [name, setName] = useState(role?.name || '')
  const [desc, setDesc] = useState(role?.description || '')
  const [active, setActive] = useState(role?.active !== false)
  const [perms, setPerms] = useState(() => {
    const base = {}
    for (const g of PERM_MODULES) for (const m of g.items) {
      base[m.key] = {}
      for (const a of m.actions) base[m.key][a] = role?.permissions?.[m.key]?.[a] || false
    }
    return base
  })
  const [saving, setSaving] = useState(false)

  const togglePerm = (mod, action) => setPerms((p) => ({ ...p, [mod]: { ...p[mod], [action]: !p[mod][action] } }))
  const tickAll = (group) => {
    setPerms((p) => {
      const next = { ...p }
      for (const item of group.items) {
        next[item.key] = {}
        for (const a of item.actions) next[item.key][a] = true
      }
      return next
    })
  }

  const submit = async () => {
    if (!name.trim()) { toast.error('Name is required.'); return }
    setSaving(true)
    try {
      const r = await tktApi.saveRole({ name, description: desc, permissions: perms, active }, role?.id)
      toast.success(role?.id ? 'Role updated.' : 'Role created.')
      onSaved(r.response)
      onClose()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white dark:bg-ink-900 shadow-2xl flex flex-col h-full overflow-hidden animate-slide-in-right">
        {/* Header */}
        <div className="shrink-0 px-6 py-4 border-b border-ink-100 dark:border-white/10">
          <div className="text-[10px] font-bold uppercase tracking-widest text-ink-400 mb-0.5">Roles</div>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold uppercase tracking-tight text-ink-900 dark:text-white">
              {role?.id ? 'Edit Role' : 'New Role'}
            </h2>
            <button onClick={onClose} className="text-ink-400 hover:text-ink-700 dark:hover:text-ink-200 transition-colors p-1"><X size={16} /></button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {/* Name + description */}
          <div className="px-6 py-5 space-y-4 border-b border-ink-100 dark:border-white/10">
            <div>
              <label className="block text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-1.5">
                Name <span className="text-rose-500">*</span>
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Support Agent"
                className="h-10 w-full px-3 border border-ink-300 dark:border-white/20 bg-white dark:bg-ink-800 text-sm text-ink-900 dark:text-white placeholder-ink-400 focus:outline-none focus:border-brand-500"
              />
              <div className="mt-1.5 text-xs text-ink-400">3 to 60 characters, starting with a letter. Say what the role is, e.g. Support Agent.</div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-1.5">What is it for?</label>
              <textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                rows={2}
                placeholder="One line that tells an admin when to give this role."
                className="w-full px-3 py-2.5 border border-ink-300 dark:border-white/20 bg-white dark:bg-ink-800 text-sm text-ink-900 dark:text-white placeholder-ink-400 focus:outline-none focus:border-brand-500 resize-none"
              />
              <div className="mt-1.5 text-xs text-ink-400">One line that tells an admin when to give this role.</div>
            </div>

            <label className="flex items-center gap-3 cursor-pointer" onClick={() => setActive((a) => !a)}>
              <div className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${active ? 'bg-brand-500' : 'bg-ink-300 dark:bg-ink-600'}`}>
                <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${active ? 'translate-x-5' : 'translate-x-1'}`} />
              </div>
              <span className="text-sm font-medium text-ink-700 dark:text-ink-200">Role is {active ? 'on' : 'off'}</span>
            </label>
          </div>

          {/* Permission matrix */}
          <div className="px-6 py-5">
            <div className="text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400 mb-4">What this role can do</div>
            {PERM_MODULES.map((group) => (
              <div key={group.group} className="border border-ink-200 dark:border-white/10 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-ink-100 dark:bg-ink-800">
                      <th className="text-left px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-ink-700 dark:text-ink-200">
                        {group.group}
                      </th>
                      <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-ink-500 w-14 text-center">View</th>
                      <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-ink-500 w-16 text-center">Create</th>
                      <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-ink-500 w-14 text-center">Edit</th>
                      <th className="px-4 py-2.5 w-20 text-right">
                        <button type="button" onClick={() => tickAll(group)} className="text-xs font-bold text-brand-500 hover:text-brand-600 uppercase tracking-wide">
                          Tick all
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((item, i) => (
                      <tr key={item.key} className={`border-t border-ink-100 dark:border-white/5 ${i % 2 === 1 ? 'bg-ink-50 dark:bg-white/[0.02]' : 'bg-white dark:bg-transparent'}`}>
                        <td className="px-4 py-3">
                          <div className="text-sm font-semibold text-ink-800 dark:text-ink-100">{item.label}</div>
                          <div className="text-xs text-ink-400 mt-0.5 leading-snug">{item.desc}</div>
                        </td>
                        {['view', 'create', 'edit', 'delete'].map((action) => (
                          <td key={action} className="px-4 py-3 text-center">
                            {item.actions.includes(action) ? (
                              <input
                                type="checkbox"
                                checked={perms[item.key]?.[action] || false}
                                onChange={() => togglePerm(item.key, action)}
                                className="w-4 h-4 accent-brand-600 cursor-pointer"
                              />
                            ) : (
                              <span className="text-ink-200 dark:text-ink-700 select-none">—</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-6 py-4 border-t border-ink-100 dark:border-white/10 flex gap-3">
          <Button variant="secondary" size="sm" onClick={onClose} className="flex-1">Cancel</Button>
          <Button size="sm" loading={saving} onClick={submit} className="flex-1">
            {role?.id ? 'Save Role' : 'Create Role'}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}

// ── Users Panel ───────────────────────────────────────────────────────────────

function UsersPanel({ role, onClose }) {
  const toast = useToast()
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const debounce = useRef(null)

  useEffect(() => {
    tktApi.roleUsers(role.id).then((r) => setUsers(r.response || [])).catch(() => {})
  }, [role.id])

  const doSearch = (val) => {
    setSearch(val)
    clearTimeout(debounce.current)
    debounce.current = setTimeout(async () => {
      if (!val.trim()) { setResults([]); return }
      const r = await tktApi.users(val)
      setResults((r.response || []).filter((u) => !users.find((m) => m.id === u.id)))
    }, 280)
  }

  const add = async (u) => {
    try {
      const r = await tktApi.setUserRole(role.id, u.id)
      setUsers((prev) => [...prev, r.response])
      setResults((prev) => prev.filter((x) => x.id !== u.id))
      setSearch('')
      toast.success(`${u.name} added.`)
    } catch (e) { toast.error(e.message) }
  }

  const remove = async (u) => {
    try {
      await tktApi.removeUserRole(role.id, u.id)
      setUsers((prev) => prev.filter((x) => x.id !== u.id))
      toast.success(`${u.name} removed.`)
    } catch (e) { toast.error(e.message) }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-white dark:bg-ink-900 shadow-2xl flex flex-col h-full overflow-hidden animate-slide-in-right">
        <div className="shrink-0 px-5 py-4 border-b border-ink-100 dark:border-white/10">
          <div className="text-[10px] font-bold uppercase tracking-widest text-ink-400 mb-0.5">Roles / {role.name}</div>
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-ink-900 dark:text-white">People</h2>
            <button onClick={onClose} className="text-ink-400 hover:text-ink-700 dark:hover:text-ink-200 p-1"><X size={16} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Search to add */}
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              value={search}
              onChange={(e) => doSearch(e.target.value)}
              placeholder="Search to add people…"
              className="h-9 w-full pl-8 pr-3 border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800 text-sm text-ink-800 dark:text-ink-200 placeholder-ink-400 focus:outline-none focus:border-brand-500"
            />
            {results.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 z-10 border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 shadow-lg max-h-48 overflow-y-auto">
                {results.map((u) => (
                  <button key={u.id} type="button" onClick={() => add(u)}
                    className="w-full text-left px-3 py-2 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors">
                    <div className="text-sm font-medium text-ink-800 dark:text-ink-200">{u.name}</div>
                    <div className="text-xs text-ink-400">{u.email}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Current people */}
          <div className="text-xs font-bold uppercase tracking-wide text-ink-500 mb-2">
            {users.length} {users.length === 1 ? 'person' : 'people'} with this role
          </div>
          {users.length === 0 ? (
            <div className="text-sm text-ink-400 py-4 text-center">No one yet — search above to add.</div>
          ) : (
            <div className="space-y-1">
              {users.map((u) => (
                <div key={u.id} className="flex items-center gap-3 px-3 py-2.5 border border-ink-100 dark:border-white/5 bg-ink-50/40 dark:bg-white/2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-ink-800 dark:text-ink-200 truncate">{u.name}</div>
                    <div className="text-xs text-ink-400 truncate">{u.email}</div>
                  </div>
                  <button type="button" onClick={() => remove(u)} className="text-ink-400 hover:text-rose-500 transition-colors shrink-0 p-1">
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function SettingsRoles() {
  const toast = useToast()
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null)   // role object or {} for new
  const [viewingUsers, setViewingUsers] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const r = await tktApi.listRoles()
      setRoles(r.response || [])
    } catch (e) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleSaved = (saved) => {
    setRoles((prev) => {
      const idx = prev.findIndex((r) => r.id === saved.id)
      if (idx >= 0) { const next = [...prev]; next[idx] = { ...prev[idx], ...saved }; return next }
      return [...prev, { ...saved, userCount: 0 }]
    })
  }

  const handleDelete = async (role) => {
    if (!confirm(`Delete role "${role.name}"? Users with this role will lose it.`)) return
    try {
      await tktApi.deleteRole(role.id)
      setRoles((prev) => prev.filter((r) => r.id !== role.id))
      toast.success(`"${role.name}" deleted.`)
    } catch (e) {
      toast.error(e.message)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-ink-900 dark:text-white">Roles</h1>
          <p className="text-sm text-ink-500 mt-1">A role is a set of permissions. Give each person one role; they can do exactly what it allows.</p>
        </div>
        <Button size="sm" icon={Plus} onClick={() => setEditing({})}>New Role</Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-ink-400">Loading…</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {roles.map((role) => {
            const pc = countPerms(role.permissions)
            const isSystem = role.system_role
            return (
              <Card key={role.id} className="p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm uppercase tracking-wide text-ink-900 dark:text-white">{role.name}</span>
                    {isSystem && (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-ink-100 dark:bg-ink-800 text-ink-500">Everything</span>
                    )}
                    {!role.active && (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400">Off</span>
                    )}
                  </div>
                  {!isSystem && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => setEditing(role)}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold border border-ink-200 dark:border-white/10 text-ink-600 dark:text-ink-300 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                      >
                        <Pencil size={11} /> Edit
                      </button>
                      <button
                        onClick={() => handleDelete(role)}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold border border-ink-200 dark:border-white/10 text-rose-500 hover:border-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors"
                      >
                        <Trash2 size={11} /> Delete
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-sm text-ink-500 dark:text-ink-400 leading-snug">{role.description || 'No description.'}</p>

                <button
                  onClick={() => setViewingUsers(role)}
                  className="flex items-center gap-2 text-xs text-ink-500 hover:text-brand-600 dark:hover:text-brand-400 transition-colors group"
                >
                  <Users size={12} />
                  <span>{role.userCount} {role.userCount === 1 ? 'person' : 'people'}</span>
                  <span className="text-ink-300 dark:text-ink-600">·</span>
                  {isSystem ? (
                    <span>all permissions</span>
                  ) : (
                    <span>{pc} permission{pc !== 1 ? 's' : ''}</span>
                  )}
                  <ChevronRight size={12} className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              </Card>
            )
          })}
        </div>
      )}

      {editing !== null && (
        <EditRolePanel
          role={Object.keys(editing).length ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
      {viewingUsers && (
        <UsersPanel role={viewingUsers} onClose={() => setViewingUsers(null)} />
      )}
    </div>
  )
}
