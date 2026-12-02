import React, { useState } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import FormField from '../../components/ui/FormField'
import Textarea from '../../components/ui/Textarea'

export default function TeamForm({ open, onClose, onSubmit, initial }) {
  const [name, setName] = useState(initial?.name || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [status, setStatus] = useState(initial?.status || 'Active')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e?.preventDefault()
    setError('')
    if (!name.trim()) {
      setError('Team name is required.')
      return
    }
    setSaving(true)
    try {
      await onSubmit({ name: name.trim(), description, status })
    } catch (err) {
      setError(err.message || 'Could not save team.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit team' : 'Create team'}
      subtitle="Teams appear as the Team option when creating/editing roles and users."
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{initial ? 'Save team' : 'Create team'}</Button>
        </>
      )}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Team name" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Marketing" />
          </FormField>
          <FormField label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </Select>
          </FormField>
        </div>
        <FormField label="Description">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this team does" />
        </FormField>
      </form>
    </Modal>
  )
}
