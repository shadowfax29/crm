import React, { useEffect, useState } from 'react'
import { Plus, Edit2, Trash2, ChevronDown, ChevronRight, ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { tktApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import ConfirmDialog from '../../components/ui/ConfirmDialog'

const FIELD_TYPES = ['TEXT', 'TEXTAREA', 'NUMBER', 'SELECT', 'DATE']

function CategoryForm({ initial, teams, onSave, onCancel, saving }) {
  const [form, setForm] = useState({
    name: initial?.name || '',
    prefix: initial?.prefix || '',
    description: initial?.description || '',
    defaultTeamId: initial?.defaultTeamId || '',
    active: initial?.active !== false,
    teamIds: initial?.teams?.map((t) => t.id) || [],
  })
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(form) }} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-1">Name *</label>
          <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required
            className="h-9 w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-3 text-sm focus:border-brand-500 focus:outline-none" />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-1">Prefix * (e.g. SUPP)</label>
          <input value={form.prefix} onChange={(e) => setForm((f) => ({ ...f, prefix: e.target.value.toUpperCase() }))} required maxLength={8}
            className="h-9 w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-3 text-sm font-mono focus:border-brand-500 focus:outline-none" />
        </div>
        <div className="col-span-2">
          <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-1">Description</label>
          <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            className="h-9 w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-3 text-sm focus:border-brand-500 focus:outline-none" />
        </div>
        {teams.length > 0 && (
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 mb-1">Default team</label>
            <select value={form.defaultTeamId} onChange={(e) => setForm((f) => ({ ...f, defaultTeamId: e.target.value }))}
              className="h-9 w-full rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-3 text-sm focus:border-brand-500 focus:outline-none">
              <option value="">— None —</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
        <div className="flex items-center gap-2 col-span-2">
          <input type="checkbox" id="catActive" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} className="rounded" />
          <label htmlFor="catActive" className="text-sm text-ink-700 dark:text-ink-200">Active</label>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="sm" loading={saving}>Save</Button>
      </div>
    </form>
  )
}

function SubForm({ catId, initial, teams, onSave, onCancel, saving }) {
  const [form, setForm] = useState({ name: initial?.name || '', defaultTeamId: initial?.defaultTeamId || '', active: initial?.active !== false })
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(catId, form, initial?.id) }} className="flex flex-wrap items-end gap-2 py-2">
      <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Subcategory name" required
        className="h-8 rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2.5 text-sm focus:border-brand-500 focus:outline-none" />
      {teams.length > 0 && (
        <select value={form.defaultTeamId} onChange={(e) => setForm((f) => ({ ...f, defaultTeamId: e.target.value }))}
          className="h-8 rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2.5 text-sm focus:border-brand-500 focus:outline-none">
          <option value="">Team: auto</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
      <Button type="submit" size="sm" loading={saving}>Save</Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
    </form>
  )
}

function FieldEditor({ fields, onSave, saving }) {
  const [items, setItems] = useState(fields || [])
  const add = () => setItems((f) => [...f, { key: '', label: '', type: 'TEXT', required: false, options: [] }])
  const update = (i, patch) => setItems((f) => f.map((x, idx) => idx === i ? { ...x, ...patch } : x))
  const remove = (i) => setItems((f) => f.filter((_, idx) => idx !== i))
  return (
    <div className="mt-2 p-3 bg-ink-50 dark:bg-white/2 rounded space-y-2">
      <div className="text-xs font-bold uppercase tracking-wide text-ink-500 mb-1">Custom Fields</div>
      {items.map((f, i) => (
        <div key={i} className="flex flex-wrap gap-1.5 items-center">
          <input value={f.key} onChange={(e) => update(i, { key: e.target.value.toLowerCase().replace(/\W/g, '_') })} placeholder="key"
            className="h-7 w-24 rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 text-xs font-mono focus:border-brand-500 focus:outline-none" />
          <input value={f.label} onChange={(e) => update(i, { label: e.target.value })} placeholder="label"
            className="h-7 w-32 rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 text-xs focus:border-brand-500 focus:outline-none" />
          <select value={f.type} onChange={(e) => update(i, { type: e.target.value })}
            className="h-7 rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-1.5 text-xs focus:border-brand-500 focus:outline-none">
            {FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          {f.type === 'SELECT' && (
            <input value={f.options?.join(', ')} onChange={(e) => update(i, { options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} placeholder="opt1, opt2"
              className="h-7 w-36 rounded border border-ink-300 dark:border-white/10 bg-white dark:bg-ink-800 px-2 text-xs focus:border-brand-500 focus:outline-none" />
          )}
          <label className="flex items-center gap-1 text-xs text-ink-500">
            <input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} /> req
          </label>
          <button type="button" onClick={() => remove(i)} className="text-rose-400 hover:text-rose-600 text-xs">✕</button>
        </div>
      ))}
      <div className="flex gap-2 mt-2">
        <Button type="button" size="sm" variant="ghost" icon={Plus} onClick={add}>Add field</Button>
        <Button type="button" size="sm" loading={saving} onClick={() => onSave(items)}>Save fields</Button>
      </div>
    </div>
  )
}

export default function SettingsCategories() {
  const navigate = useNavigate()
  const { can } = useAuth()
  const toast = useToast()
  const [categories, setCategories] = useState([])
  const [teams, setTeams] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingCat, setEditingCat] = useState(null)
  const [creatingCat, setCreatingCat] = useState(false)
  const [savingCat, setSavingCat] = useState(false)
  const [savingSub, setSavingSub] = useState(false)
  const [savingFields, setSavingFields] = useState(false)
  const [expandedCat, setExpandedCat] = useState({})
  const [addingSub, setAddingSub] = useState(null)
  const [editingSub, setEditingSub] = useState(null)
  const [editingFields, setEditingFields] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const [c, t] = await Promise.all([tktApi.categories(), tktApi.teams()])
      setCategories(c.response || [])
      setTeams((t.response || []).map((tm) => ({ id: tm.id, name: tm.name })))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleSaveCat = async (data) => {
    setSavingCat(true)
    try {
      await tktApi.saveCategory(data, editingCat?.id)
      toast.success(editingCat ? 'Category updated.' : 'Category created.')
      setEditingCat(null)
      setCreatingCat(false)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingCat(false)
    }
  }

  const handleSaveSub = async (catId, data, subId) => {
    setSavingSub(true)
    try {
      await tktApi.saveSub(catId, data, subId)
      toast.success('Subcategory saved.')
      setAddingSub(null)
      setEditingSub(null)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingSub(false)
    }
  }

  const handleSaveFields = async (subId, fields) => {
    setSavingFields(true)
    try {
      await tktApi.setFields(subId, fields)
      toast.success('Fields saved.')
      setEditingFields(null)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingFields(false)
    }
  }

  const handleDeleteSub = async () => {
    try {
      await tktApi.deleteSub(deleteTarget.catId, deleteTarget.id)
      toast.success('Subcategory deleted.')
      setDeleteTarget(null)
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <div className="tm-bg">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <button type="button" onClick={() => navigate('/tickets')}
            className="mb-2 flex items-center gap-1.5 text-xs text-ink-500 hover:text-brand-600 transition-colors">
            <ArrowLeft size={13} /> Back to tickets
          </button>
          <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">Ticket Categories</h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Manage categories, subcategories and custom fields.</p>
        </div>
        {can('tkt_categories', 'edit') && (
          <Button size="sm" icon={Plus} onClick={() => { setCreatingCat(true); setEditingCat(null) }}>New Category</Button>
        )}
      </div>

      {creatingCat && (
        <Card className="mb-4">
          <div className="p-5">
            <h3 className="text-sm font-bold text-ink-700 dark:text-ink-200 mb-4">New Category</h3>
            <CategoryForm teams={teams} onSave={handleSaveCat} onCancel={() => setCreatingCat(false)} saving={savingCat} />
          </div>
        </Card>
      )}

      {loading && <div className="text-center text-sm text-ink-400 py-8">Loading…</div>}

      <div className="space-y-3">
        {categories.map((cat) => {
          const expanded = expandedCat[cat.id]
          return (
            <Card key={cat.id}>
              {editingCat?.id === cat.id ? (
                <div className="p-5">
                  <h3 className="text-sm font-bold text-ink-700 dark:text-ink-200 mb-4">Edit "{cat.name}"</h3>
                  <CategoryForm initial={cat} teams={teams} onSave={handleSaveCat} onCancel={() => setEditingCat(null)} saving={savingCat} />
                </div>
              ) : (
                <>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2 cursor-pointer" onClick={() => setExpandedCat((e) => ({ ...e, [cat.id]: !e[cat.id] }))}>
                        {expanded ? <ChevronDown size={16} className="text-ink-400 mt-0.5 shrink-0" /> : <ChevronRight size={16} className="text-ink-400 mt-0.5 shrink-0" />}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-ink-900 dark:text-white">{cat.name}</span>
                            <span className="font-mono text-xs text-ink-400 bg-ink-100 dark:bg-white/5 px-1.5 py-0.5 rounded">{cat.prefix}</span>
                            {!cat.active && <Badge color="gray">Inactive</Badge>}
                          </div>
                          <div className="text-xs text-ink-500 mt-0.5">
                            {cat.subcategories?.length || 0} subcategories · {cat.ticketCount} tickets
                            {cat.teams?.length > 0 && ` · ${cat.teams.map((t) => t.name).join(', ')}`}
                          </div>
                        </div>
                      </div>
                      {can('tkt_categories', 'edit') && (
                        <div className="flex gap-1 shrink-0">
                          <Button size="sm" variant="ghost" icon={Edit2} onClick={() => { setEditingCat(cat); setCreatingCat(false) }}>Edit</Button>
                        </div>
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="border-t border-ink-100 dark:border-white/5 px-5 pb-4">
                      <div className="pt-3 space-y-1">
                        {cat.subcategories?.map((sub) => (
                          <div key={sub.id}>
                            {editingSub?.id === sub.id ? (
                              <SubForm catId={cat.id} initial={sub} teams={teams} onSave={handleSaveSub} onCancel={() => setEditingSub(null)} saving={savingSub} />
                            ) : (
                              <div className="flex items-center gap-2 group py-1">
                                <span className="text-sm text-ink-700 dark:text-ink-200">{sub.name}</span>
                                {!sub.active && <Badge color="gray" size="xs">Inactive</Badge>}
                                {sub.fields?.length > 0 && <span className="text-xs text-ink-400">{sub.fields.length} fields</span>}
                                {can('tkt_categories', 'edit') && (
                                  <div className="ml-auto hidden group-hover:flex gap-1">
                                    <Button size="sm" variant="ghost" onClick={() => setEditingSub(sub)}>Edit</Button>
                                    <Button size="sm" variant="ghost" onClick={() => setEditingFields(editingFields === sub.id ? null : sub.id)}>Fields</Button>
                                    <Button size="sm" variant="dangerGhost" icon={Trash2} onClick={() => setDeleteTarget({ ...sub, catId: cat.id })}>Del</Button>
                                  </div>
                                )}
                              </div>
                            )}
                            {editingFields === sub.id && (
                              <FieldEditor fields={sub.fields} saving={savingFields} onSave={(fields) => handleSaveFields(sub.id, fields)} />
                            )}
                          </div>
                        ))}
                      </div>
                      {can('tkt_categories', 'edit') && (
                        addingSub === cat.id ? (
                          <SubForm catId={cat.id} teams={teams} onSave={handleSaveSub} onCancel={() => setAddingSub(null)} saving={savingSub} />
                        ) : (
                          <Button size="sm" variant="ghost" icon={Plus} className="mt-2" onClick={() => setAddingSub(cat.id)}>Add subcategory</Button>
                        )
                      )}
                    </div>
                  )}
                </>
              )}
            </Card>
          )
        })}
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title={`Delete subcategory "${deleteTarget.name}"?`}
          message="Existing tickets in this subcategory will remain, but new tickets cannot be created with it."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleDeleteSub}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
