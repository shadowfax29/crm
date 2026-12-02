import React, { useEffect, useState } from 'react'
import { UserPlus } from 'lucide-react'
import Modal from './ui/Modal'
import Button from './ui/Button'
import Select from './ui/Select'
import FormField from './ui/FormField'
import { usersApi } from '../api/client'
import { assignableTeamsFor, TEAM_LABELS } from '../constants/teams'
import { useAuth } from '../context/AuthContext'

export default function AssignDialog({ open, onClose, record, moduleName, onAssigned, alsoRelatedLabel }) {
  const { user } = useAuth()
  const teams = assignableTeamsFor(user)
  const [team, setTeam] = useState(teams[0] || 'SD')
  const [userId, setUserId] = useState('')
  const [alsoRelated, setAlsoRelated] = useState(!!alsoRelatedLabel)
  const [error, setError] = useState('')
  const [members, setMembers] = useState([])

  useEffect(() => {
    if (!open || !team) return
    usersApi.list({ team }).then((r) => setMembers(r.data || [])).catch(() => setMembers([]))
  }, [team, open])

  const submit = (e) => {
    e?.preventDefault()
    const assignee = members.find((m) => m.id === userId)
    if (!assignee) {
      setError('Select a user from the team.')
      return
    }
    onAssigned({ assignee, alsoRelated })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Assign to team user"
      subtitle="The assignee becomes the working owner and will see this record in their workspace."
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} icon={UserPlus}>Assign</Button>
        </>
      )}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <FormField label="Team" required>
          <Select value={team} onChange={(e) => { setTeam(e.target.value); setUserId('') }}>
            {teams.map((t) => <option key={t} value={t}>{TEAM_LABELS[t] || t}</option>)}
          </Select>
        </FormField>
        <FormField label="User" required>
          <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Select a {team} user</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name} · {m.title || m.team}</option>
            ))}
          </Select>
        </FormField>
        {alsoRelatedLabel && (
          <label className="flex items-center gap-2 text-sm text-ink-600 dark:text-ink-300">
            <input type="checkbox" checked={alsoRelated} onChange={(e) => setAlsoRelated(e.target.checked)} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 dark:text-brand-400 focus-ring" />
            {alsoRelatedLabel}
          </label>
        )}
      </form>
    </Modal>
  )
}
