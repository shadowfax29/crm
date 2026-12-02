import React, { useEffect, useState } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import FormField from '../../components/ui/FormField'
import Textarea from '../../components/ui/Textarea'
import PrivilegeMatrix from './PrivilegeMatrix'
import { emptyPrivileges } from '../../constants/modules'
import { teamApi } from '../../api/client'

export default function RoleForm({ open, onClose, onSubmit, initial }) {
  const [name, setName] = useState(initial?.name || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [status, setStatus] = useState(initial?.status || 'Active')
  const [team, setTeam] = useState(initial?.team || '')
  const [teams, setTeams] = useState([])
  const [dataCountPerUser, setDataCountPerUser] = useState(initial?.data_count_per_user || '')
  const [privileges, setPrivileges] = useState(initial?.privileges || emptyPrivileges())
  const [error, setError] = useState('')

  const locked = !!initial?.is_system

  useEffect(() => {
    if (!open) return
    teamApi.list().then((r) => setTeams(r.data || [])).catch(() => setTeams([]))
  }, [open])

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (!name.trim()) {
      setError('Role name is required.')
      return
    }
    try {
      await onSubmit({ name: name.trim(), description, status, team: team || null, privileges, dataCountPerUser: dataCountPerUser ? Number(dataCountPerUser) : null })
    } catch (err) {
      setError(err.message || 'Could not save role.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={initial ? 'Edit role' : 'Create role'}
      subtitle="Grant module access and CRUD actions. Users with this role only see what you enable here."
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={locked && !initial}>{initial ? 'Save role' : 'Create role'}</Button>
        </>
      )}
    >
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Role name" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} disabled={locked} placeholder="e.g. BD Team Representative" />
          </FormField>
          <FormField label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} disabled={locked}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </Select>
          </FormField>
          <FormField label="Team" hint="Which team this role belongs to — filters the Role list when creating a user">
            <Select value={team} onChange={(e) => setTeam(e.target.value)} disabled={locked} placeholder="Select team">
              {teams.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Data Count Per User" hint="Used for POC Company Data Delivery — companies sent per day (weekly = ×5).">
            <Input type="number" min="0" value={dataCountPerUser} onChange={(e) => setDataCountPerUser(e.target.value)} placeholder="e.g. 150" />
          </FormField>
        </div>
        <FormField label="Description">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this role is allowed to do" />
        </FormField>
        <div>
          <p className="label-base mb-2">Module & action access</p>
          <PrivilegeMatrix value={privileges} onChange={setPrivileges} locked={locked} />
        </div>
      </form>
    </Modal>
  )
}
