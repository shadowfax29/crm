import React, { useEffect, useState } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import FormField from '../../components/ui/FormField'
import { teamApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'

export default function UserForm({ open, onClose, onSubmit, initial, roles }) {
  const { user: actingUser } = useAuth()
  const [name, setName] = useState(initial?.name || '')
  const [email, setEmail] = useState(initial?.email || '')
  const [team, setTeam] = useState(initial?.team || '')
  const [roleId, setRoleId] = useState(initial?.role_id || '')
  const [teams, setTeams] = useState([])
  const [status, setStatus] = useState(initial?.status || 'Active')
  const [isRoot, setIsRoot] = useState(!!initial?.is_root)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    teamApi.list().then((r) => {
      const list = r.data || []
      setTeams(list)
      if (!team && list.length) setTeam(list[0].name)
    }).catch(() => setTeams([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Role list is scoped to the selected team — the currently-assigned role
  // stays visible even if it predates having a team set, so editing an
  // existing user never shows a blank/mismatched Role select.
  const activeRoles = roles.filter((r) =>
    (r.status === 'Active' || r.id === initial?.role_id) && (r.team === team || r.id === initial?.role_id)
  )
  const canGrantRoot = !!actingUser?.isSuper && !initial?.is_super

  const submit = async (e) => {
    e?.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onSubmit({
        name: name.trim(),
        email: email.trim(),
        roleId,
        team,
        status: initial?.is_root ? 'Active' : status,
        ...(canGrantRoot ? { isRoot } : {}),
      })
    } catch (err) {
      setError(err.message || 'Could not save user.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit user' : 'Create user'}
      subtitle={initial
        ? "The assigned role controls which modules this person can open after login."
        : "A temporary password is generated automatically — you'll see it once after creating this user, and they'll be required to set their own on first login."}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{initial ? 'Save user' : 'Create user'}</Button>
        </>
      )}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Full name" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" />
          </FormField>
          <FormField label="Work email" required>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jane@tapmind.com" />
          </FormField>
          <FormField label="Team" required>
            <Select value={team} onChange={(e) => { setTeam(e.target.value); setRoleId('') }}>
              {teams.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Role" required hint="Only roles belonging to the selected team">
            <Select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              <option value="">Select a role</option>
              {activeRoles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </Select>
          </FormField>
          <FormField label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} disabled={!!initial?.is_root}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </Select>
          </FormField>
          {canGrantRoot && (
            <FormField label="Root access" hint="Only the Super User can grant or revoke Root.">
              <label className="mt-2 flex items-center gap-2 text-sm text-ink-600 dark:text-ink-300">
                <input type="checkbox" checked={isRoot} onChange={(e) => setIsRoot(e.target.checked)} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 dark:text-brand-400 focus-ring" />
                Make this user a Root user
              </label>
            </FormField>
          )}
        </div>
      </form>
    </Modal>
  )
}
