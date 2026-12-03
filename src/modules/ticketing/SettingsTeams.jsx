import React, { useEffect, useState } from 'react'
import { Plus, Trash2, Users, X, ArrowLeft, Search, ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { tktApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import ConfirmDialog from '../../components/ui/ConfirmDialog'

const METHODS = [
  { key: 'MANUAL',      label: 'Manual — lead assigns each ticket' },
  { key: 'ROUND_ROBIN', label: 'Round-robin — cycle through agents' },
  { key: 'LEAST_OPEN',  label: 'Least open — agent with fewest tickets' },
  { key: 'SELF_PICK',   label: 'Self-pick — agents pick their own' },
]

const PRIVILEGES = ['ASSOCIATE', 'LEAD', 'ADMIN']

// ── Slide-in panel wrapper ────────────────────────────────────────────────────

function SlidePanel({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white dark:bg-ink-900 shadow-2xl flex flex-col h-full overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-ink-100 dark:border-white/10">
          <h2 className="font-bold text-ink-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} className="text-ink-400 hover:text-ink-700 dark:hover:text-ink-200 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  )
}

// ── Edit panel ────────────────────────────────────────────────────────────────

function EditPanel({ team, categories, onSave, onClose, saving }) {
  const isNew = !team?.id
  const [form, setForm] = useState({
    name: team?.name || '',
    assignmentMethod: team?.assignmentMethod || 'MANUAL',
    maxOpen: team?.maxOpen || 8,
    active: team?.active !== false,
    categoryIds: team?.categories?.map((c) => c.id) || [],
  })

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const toggleCat = (id) => set('categoryIds', form.categoryIds.includes(id)
    ? form.categoryIds.filter((x) => x !== id)
    : [...form.categoryIds, id])

  return (
    <SlidePanel title={isNew ? 'New Team' : `Edit — ${team.name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSave(form) }} className="space-y-5">
        {/* Name */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-1">Team name *</label>
          <input
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            required
            className="h-10 w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-3 text-sm text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none"
          />
        </div>

        {/* Assignment method */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-2">How tickets are given out</label>
          <div className="space-y-2">
            {METHODS.map((m) => (
              <label key={m.key} className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${form.assignmentMethod === m.key ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-ink-200 dark:border-white/10 hover:border-ink-300'}`}>
                <input
                  type="radio"
                  name="method"
                  value={m.key}
                  checked={form.assignmentMethod === m.key}
                  onChange={() => set('assignmentMethod', m.key)}
                  className="mt-0.5 shrink-0"
                />
                <span className={`text-sm ${form.assignmentMethod === m.key ? 'font-semibold text-brand-700 dark:text-brand-300' : 'text-ink-700 dark:text-ink-200'}`}>{m.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Max open */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-1">Max open per agent</label>
          <input
            type="number"
            min={1}
            max={99}
            value={form.maxOpen}
            onChange={(e) => set('maxOpen', Number(e.target.value))}
            className="h-10 w-32 rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-3 text-sm focus:border-brand-500 focus:outline-none"
          />
        </div>

        {/* Categories */}
        {categories.length > 0 && (
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-2">Handles categories</label>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => {
                const on = form.categoryIds.includes(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCat(c.id)}
                    className={`h-7 rounded px-2.5 text-xs font-bold border transition-colors ${on ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'border-ink-200 dark:border-white/10 text-ink-500 hover:border-ink-400'}`}
                  >
                    {c.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Active */}
        <label className="flex items-center gap-3 cursor-pointer">
          <div
            onClick={() => set('active', !form.active)}
            className={`w-11 h-6 rounded-full transition-colors relative ${form.active ? 'bg-brand-500' : 'bg-ink-300 dark:bg-ink-600'}`}
          >
            <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.active ? 'translate-x-6' : 'translate-x-1'}`} />
          </div>
          <span className="text-sm font-semibold text-ink-700 dark:text-ink-200">{form.active ? 'Active' : 'Inactive'}</span>
        </label>

        <div className="flex gap-2 pt-2">
          <Button type="button" variant="secondary" size="md" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" size="md" loading={saving} className="flex-1">Save Team</Button>
        </div>
      </form>
    </SlidePanel>
  )
}

// ── Members panel ─────────────────────────────────────────────────────────────

function MembersPanel({ team, onClose, onChanged }) {
  const toast = useToast()
  const [members, setMembers] = useState(team.members || [])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)

  const search = async (q) => {
    if (!q.trim()) { setResults([]); return }
    setSearching(true)
    try {
      const r = await tktApi.users(q)
      const existing = new Set(members.map((m) => m.userId))
      setResults((r.response || []).filter((u) => !existing.has(u.id)))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSearching(false)
    }
  }

  const addMember = async (user) => {
    setSaving(true)
    try {
      await tktApi.addTeamMember(team.id, user.id, 'ASSOCIATE')
      const updated = [...members, { userId: user.id, name: user.name, email: user.email, privilege: 'ASSOCIATE' }]
      setMembers(updated)
      setResults((r) => r.filter((u) => u.id !== user.id))
      setQuery('')
      onChanged()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const removeMember = async (userId) => {
    setSaving(true)
    try {
      await tktApi.removeTeamMember(team.id, userId)
      setMembers((m) => m.filter((x) => x.userId !== userId))
      onChanged()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const setPrivilege = async (userId, privilege) => {
    try {
      await tktApi.addTeamMember(team.id, userId, privilege)
      setMembers((m) => m.map((x) => x.userId === userId ? { ...x, privilege } : x))
      onChanged()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <SlidePanel title={`Members — ${team.name}`} onClose={onClose}>
      <div className="space-y-5">
        {/* Search to add */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-2">Add a person</label>
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); search(e.target.value) }}
              placeholder="Type name or email…"
              className="h-10 w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 pl-8 pr-3 text-sm text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none"
            />
          </div>
          {results.length > 0 && (
            <div className="mt-1 rounded border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 shadow-lg divide-y divide-ink-100 dark:divide-white/5">
              {results.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  disabled={saving}
                  onClick={() => addMember(u)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm hover:bg-brand-50 dark:hover:bg-white/5 text-left disabled:opacity-50"
                >
                  <span className="font-medium text-ink-800 dark:text-ink-200">{u.name}</span>
                  <span className="text-xs text-ink-400">{u.email}</span>
                </button>
              ))}
            </div>
          )}
          {searching && <p className="mt-1 text-xs text-ink-400">Searching…</p>}
        </div>

        {/* Current members */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold uppercase tracking-wide text-ink-500">Current members</label>
            <span className="text-xs text-ink-400">{members.length}</span>
          </div>
          {members.length === 0 ? (
            <p className="text-xs text-ink-400 text-center py-4">No members yet.</p>
          ) : (
            <div className="space-y-2">
              {members.map((m) => (
                <div key={m.userId} className="flex items-center gap-3 p-2.5 rounded-lg border border-ink-100 dark:border-white/10 bg-ink-50 dark:bg-ink-800/40">
                  <span className="w-7 h-7 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center text-xs font-bold text-brand-700 dark:text-brand-300 shrink-0">
                    {m.name?.[0]?.toUpperCase() || '?'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink-800 dark:text-ink-200 truncate">{m.name}</div>
                    {m.email && <div className="text-xs text-ink-400 truncate">{m.email}</div>}
                  </div>
                  <select
                    value={m.privilege}
                    onChange={(e) => setPrivilege(m.userId, e.target.value)}
                    className="rounded border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-800 px-1.5 py-1 text-xs focus:border-brand-500 focus:outline-none"
                  >
                    {PRIVILEGES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => removeMember(m.userId)}
                    className="text-ink-400 hover:text-rose-500 transition-colors disabled:opacity-40"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </SlidePanel>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function SettingsTeams() {
  const navigate = useNavigate()
  const { can } = useAuth()
  const toast = useToast()
  const [teams, setTeams] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [editTeam, setEditTeam] = useState(null)   // null | false (new) | team object
  const [membersTeam, setMembersTeam] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const [t, c] = await Promise.all([tktApi.teams(), tktApi.categories()])
      setTeams(t.response || [])
      setCategories((c.response || []).map((cat) => ({ id: cat.id, name: cat.name })))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleSave = async (data) => {
    setSaving(true)
    try {
      await tktApi.saveTeam(data, editTeam?.id)
      toast.success(editTeam?.id ? 'Team updated.' : 'Team created.')
      setEditTeam(null)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    try {
      await tktApi.deleteTeam(deleteTarget.id)
      toast.success('Team deleted.')
      setDeleteTarget(null)
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const canEdit = can('tkt_teams', 'edit')

  return (
    <div className="tm-bg">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate('/tickets')}
            className="mb-2 flex items-center gap-1.5 text-xs text-ink-500 hover:text-brand-600 transition-colors"
          >
            <ArrowLeft size={13} /> Back to tickets
          </button>
          <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">Ticket Teams</h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Manage support teams, assignment rules, and members.</p>
        </div>
        {canEdit && (
          <Button size="sm" icon={Plus} onClick={() => setEditTeam(false)}>New Team</Button>
        )}
      </div>

      {/* Team list */}
      <div className="space-y-3">
        {loading && <div className="text-center text-sm text-ink-400 py-8">Loading…</div>}
        {!loading && teams.length === 0 && (
          <div className="text-center text-sm text-ink-400 py-8">No teams yet.</div>
        )}
        {teams.map((team) => (
          <Card key={team.id}>
            <div className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-ink-900 dark:text-white">{team.name}</h3>
                    {!team.active && <Badge color="gray">Inactive</Badge>}
                    <Badge color="blue">{METHODS.find((m) => m.key === team.assignmentMethod)?.label.split(' ')[0] || team.assignmentMethod}</Badge>
                  </div>
                  <p className="text-xs text-ink-500 mt-0.5">
                    {team.openTickets ?? 0} open · {team.members?.length || 0} members · max {team.maxOpen}/agent
                  </p>
                  {team.categories?.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {team.categories.map((c) => (
                        <span key={c.id} className="rounded bg-ink-100 dark:bg-white/5 px-1.5 py-0.5 text-[11px] text-ink-600 dark:text-ink-400">{c.name}</span>
                      ))}
                    </div>
                  )}
                  {team.members?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {team.members.slice(0, 6).map((m) => (
                        <span key={m.userId} className="flex items-center gap-1 rounded-full bg-ink-100 dark:bg-white/5 px-2 py-0.5 text-[11px] text-ink-700 dark:text-ink-300">
                          <Users size={9} className="text-ink-400" />
                          {m.name}
                          {m.privilege !== 'ASSOCIATE' && <span className="text-brand-600 dark:text-brand-400 font-semibold ml-0.5">{m.privilege}</span>}
                        </span>
                      ))}
                      {team.members.length > 6 && (
                        <span className="text-[11px] text-ink-400">+{team.members.length - 6} more</span>
                      )}
                    </div>
                  )}
                </div>
                {canEdit && (
                  <div className="flex gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Users}
                      onClick={() => setMembersTeam(team)}
                    >
                      Members
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={ChevronRight}
                      onClick={() => setEditTeam(team)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="dangerGhost"
                      icon={Trash2}
                      onClick={() => setDeleteTarget(team)}
                    />
                  </div>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Edit slide-in */}
      {editTeam !== null && (
        <EditPanel
          team={editTeam || null}
          categories={categories}
          onSave={handleSave}
          onClose={() => setEditTeam(null)}
          saving={saving}
        />
      )}

      {/* Members slide-in */}
      {membersTeam && (
        <MembersPanel
          team={membersTeam}
          onClose={() => setMembersTeam(null)}
          onChanged={load}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={`Delete team "${deleteTarget.name}"?`}
          message="This will remove the team and unassign its members. Existing tickets will remain."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
