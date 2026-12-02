import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, Info, UserSquare2, UserPlus, Link as LinkIcon, StickyNote, CalendarClock, XCircle } from 'lucide-react'
import { meetingApi, usersApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Breadcrumbs from '../../components/ui/Breadcrumbs'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import FormField from '../../components/ui/FormField'
import Modal from '../../components/ui/Modal'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { InfoGrid } from '../../components/DetailSection'
import ActivityTimeline from '../../components/ActivityTimeline'
import EmptyState from '../../components/ui/EmptyState'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import MeetingForm from './MeetingForm'
import NoteItem from '../../components/NoteItem'
import NotFound from '../../pages/NotFound'
import { formatDateTime, formatDate } from '../../utils/date'
import FormattedText from '../../components/ui/FormattedText'
import { RescheduleMeetingModal, CancelMeetingDialog, canRescheduleMeeting, canCancelMeeting, editableStatusOptions } from './MeetingActionDialogs'
// Same SD + AM team list as the create form.
// list of eligible users.
const ASSIGNABLE_TEAMS = 'SD,AM'

// Matches LeadDetail's explicit Edit -> Update pattern: status doesn't
// change until the user confirms, no auto-save on select.
function EditableField({ label, value, options, onChange }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-400 dark:text-ink-500">{label}</p>
      <div className="mt-1 max-w-xs">
        <Select size="sm" value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder="Select">
          {options.map((o) => {
            const opt = typeof o === 'object' ? o : { value: o, label: o }
            return <option key={opt.value} value={opt.value}>{opt.label}</option>
          })}
        </Select>
      </div>
    </div>
  )
}

export default function MeetingDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, can } = useAuth()
  const toast = useToast()
  const [meeting, setMeeting] = useState(null)
  const [poc, setPoc] = useState(null)
  const [assignees, setAssignees] = useState([])
  const [activities, setActivities] = useState([])
  const [notes, setNotes] = useState([])
  const [newNote, setNewNote] = useState('')
  const [addingNote, setAddingNote] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignableUsers, setAssignableUsers] = useState([])
  const [assigneeIds, setAssigneeIds] = useState([])
  const [assigning, setAssigning] = useState(false)
  const [editingStatus, setEditingStatus] = useState(false)
  const [editStatus, setEditStatus] = useState('')
  const [savingStatus, setSavingStatus] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)

  const load = async () => {
    try {
      const res = await meetingApi.get(id)
      setMeeting(res.meeting)
      setPoc(res.poc)
      setAssignees(res.assignees || [])
      setActivities(res.activities || [])
      const notesRes = await meetingApi.listNotes(id)
      setNotes(notesRes.data || [])
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoaded(true)
    }
  }

  useEffect(() => { load() }, [id])

  useEffect(() => {
    if (!assignOpen) return
    usersApi.list({ team: ASSIGNABLE_TEAMS }).then((r) => setAssignableUsers(r.data || [])).catch(() => setAssignableUsers([]))
    setAssigneeIds(assignees.map((a) => a.user_id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignOpen])

  if (!loaded) return <p className="p-6 text-sm text-ink-500">Loading…</p>
  if (!meeting) return <NotFound />

  const handleUpdate = async (data) => {
    try {
      await meetingApi.update(meeting.id, data)
      toast.success('Meeting updated.')
      setEditOpen(false)
      await load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleDelete = async () => {
    try {
      await meetingApi.remove(meeting.id)
      toast.success('Meeting deleted.')
      navigate('/meetings')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const openStatusEdit = () => {
    setEditStatus(meeting.status)
    setEditingStatus(true)
  }

  const saveStatusEdit = async () => {
    setSavingStatus(true)
    try {
      // title/dateTime are the only fields updateMeeting always requires —
      // everything else (leadId, meetingType, variant, link, followUpDate,
      // notes, assignees) falls back to the current record when omitted.
      await meetingApi.update(meeting.id, { title: meeting.title, dateTime: meeting.date_time, status: editStatus })
      toast.success('Meeting status updated.')
      setEditingStatus(false)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingStatus(false)
    }
  }

  const toggleAssignee = (userId) => {
    setAssigneeIds((ids) => (ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId]))
  }

  const handleAssign = async () => {
    if (!assigneeIds.length) return
    setAssigning(true)
    try {
      const res = await meetingApi.assign(meeting.id, { assigneeIds })
      const names = (res.assignees || []).map((a) => a.name).join(', ')
      toast.success(`Meeting assigned to ${names || 'selected users'}.`)
      setAssignOpen(false)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setAssigning(false)
    }
  }

  const submitNote = async () => {
    if (!newNote.trim()) return
    setAddingNote(true)
    try {
      await meetingApi.addNote(id, newNote.trim())
      setNewNote('')
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setAddingNote(false)
    }
  }

  const saveNote = async (noteId, body) => {
    try {
      await meetingApi.updateNote(id, noteId, body)
      await load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Meetings', to: '/meetings' }, { label: meeting.title }]} />
      <div className="mb-5 mt-1 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5"><h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{meeting.title}</h1><Badge>{meeting.status}</Badge></div>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{formatDateTime(meeting.date_time)} · {meeting.meeting_type || '—'} · {meeting.meeting_variant || '—'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('meetings', 'edit') && canRescheduleMeeting(meeting) && (
            <Button icon={CalendarClock} onClick={() => setRescheduleOpen(true)}>Reschedule</Button>
          )}
          {can('meetings', 'edit') && canCancelMeeting(meeting) && (
            <Button variant="dangerGhost" icon={XCircle} onClick={() => setCancelOpen(true)}>Cancel Meeting</Button>
          )}
          {meeting.meeting_variant === 'Meeting Link' && meeting.meeting_link && (
            <Button variant="secondary" icon={LinkIcon} onClick={() => window.open(meeting.meeting_link, '_blank', 'noopener')}>Join</Button>
          )}
          {can('meetings', 'edit') && <Button variant="secondary" icon={UserPlus} onClick={() => setAssignOpen(true)}>Reassign</Button>}
          {can('meetings', 'edit') && <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>}
          {can('meetings', 'delete') && <Button variant="dangerGhost" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader
              title="Meeting Details" icon={Info}
              action={can('meetings', 'edit') && !editingStatus && (
                <Button size="sm" variant="secondary" icon={Pencil} onClick={openStatusEdit}>Edit</Button>
              )}
            />
            <CardBody>
              {editingStatus && (
                <div className="mb-4 space-y-3 border-b border-ink-100 dark:border-white/10 pb-4">
                  <EditableField label="Status" value={editStatus} options={editableStatusOptions(meeting.status)} onChange={setEditStatus} />
                  <div className="flex gap-2">
                    <Button size="sm" loading={savingStatus} onClick={saveStatusEdit}>Update</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditingStatus(false)}>Cancel</Button>
                  </div>
                </div>
              )}
              <InfoGrid items={[
                { label: 'Status', value: meeting.status },
                { label: 'Lead', value: meeting.lead_name },
                { label: 'Purpose', value: meeting.meeting_type },
                { label: 'Variant', value: meeting.meeting_variant },
                ...(meeting.meeting_variant === 'Meeting Link' ? [{ label: 'Meeting Link', value: meeting.meeting_link }] : []),
                { label: 'Date & Time', value: formatDateTime(meeting.date_time) },
                ...(meeting.status === 'Rescheduled' && meeting.follow_up_date ? [{ label: 'Follow-up Date', value: formatDate(meeting.follow_up_date) }] : []),
                { label: 'Assigned To', value: assignees.length ? assignees.map((a) => `${a.user_name}${a.user_team ? ` (${a.user_team})` : ''}`).join(', ') : 'Unassigned' },
                { label: 'Created', value: `${formatDate(meeting.created_at)} by ${meeting.created_by_name}` },
              ]} />
              {meeting.notes && (
                <div className="mt-4 border-t border-ink-100 dark:border-white/10 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Notes / Context</p>
                  <FormattedText className="mt-1 text-sm text-ink-700 dark:text-ink-200" text={meeting.notes} />
                </div>
              )}
            </CardBody>
          </Card>

          {meeting.lead_id && (
            <Card>
              <CardHeader title="Lead" icon={UserSquare2} />
              <CardBody className="space-y-3">
                <button onClick={() => navigate(`/leads/${meeting.lead_id}`)} className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">{meeting.lead_name}</button>
                {poc && (
                  <div className="grid grid-cols-1 gap-1 border-t border-ink-100 dark:border-white/10 pt-3 text-sm sm:grid-cols-3">
                    <p><span className="text-ink-400">POC:</span> {poc.first_name} {poc.last_name || ''}</p>
                    <p><span className="text-ink-400">Country:</span> {poc.poc_country || '—'}</p>
                    <p><span className="text-ink-400">Contact No:</span> {poc.country_code || ''} {poc.contact_no || '—'}</p>
                  </div>
                )}
                {meeting.lead_context && (
                  <div className="border-t border-ink-100 dark:border-white/10 pt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Lead Context / Description</p>
                    <FormattedText className="mt-1 text-sm text-ink-700 dark:text-ink-200" text={meeting.lead_context} />
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Notes" subtitle="Everyone can add notes; only the author can edit theirs" icon={StickyNote} />
            <CardBody>
              {can('meetings', 'edit') && (
                <div className="mb-4 space-y-2">
                  <Textarea rows={4} value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="Add a note about this meeting…" />
                  <Button size="sm" loading={addingNote} onClick={submitNote}>Add Note</Button>
                </div>
              )}
              {notes.length ? (
                <ol className="space-y-3">
                  {notes.map((n) => <NoteItem key={n.id} note={n} currentUserId={user?.id} onSave={saveNote} />)}
                </ol>
              ) : (
                <EmptyState title="No notes yet" description="Add MOM/context on this meeting's conversation and outcome." />
              )}
            </CardBody>
          </Card>
        </div>
        <ActivityTimeline activities={activities} />
      </div>

      <MeetingForm open={editOpen} onClose={() => setEditOpen(false)} onSubmit={handleUpdate} initial={meeting} initialAssignees={assignees} user={user} />
      <RescheduleMeetingModal open={rescheduleOpen} meeting={meeting} onClose={() => setRescheduleOpen(false)} onDone={load} />
      <CancelMeetingDialog open={cancelOpen} meeting={meeting} onClose={() => setCancelOpen(false)} onDone={load} onReschedule={() => setRescheduleOpen(true)} />
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} title="Delete this meeting?" description={`"${meeting.title}" will be permanently removed.`} />

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Reassign meeting"
        subtitle="Assign to one or more SDM, SDR, or AM users."
        footer={(
          <>
            <Button variant="secondary" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button loading={assigning} onClick={handleAssign}>Assign</Button>
          </>
        )}
      >
        <FormField label="User(s)" required hint="Select one or more">
          <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-ink-200 dark:border-white/10 p-2.5 sm:grid-cols-2 max-h-48 overflow-y-auto">
            {assignableUsers.length === 0 && <p className="text-sm text-ink-400">No eligible users found.</p>}
            {assignableUsers.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-sm text-ink-700 dark:text-ink-200">
                <input
                  type="checkbox"
                  checked={assigneeIds.includes(m.id)}
                  onChange={() => toggleAssignee(m.id)}
                  className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 dark:text-brand-400 focus-ring"
                />
                {m.name}{m.title ? ` · ${m.title}` : ` · ${m.team}`}
              </label>
            ))}
          </div>
        </FormField>
      </Modal>
    </div>
  )
}
