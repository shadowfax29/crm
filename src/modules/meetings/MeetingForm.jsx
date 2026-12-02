import React, { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { MEETING_TYPES, MEETING_VARIANTS } from '../../constants/options'
import { editableStatusOptions } from './MeetingActionDialogs'
import { leadApi, usersApi } from '../../api/client'

// Assignable users = everyone active in the SD and AM teams (matched by team,
// not title — many real SD users have no title set).
const ASSIGNABLE_TEAMS = 'SD,AM'

const EMPTY = {
  title: '', leadId: '', assigneeIds: [], meetingType: 'Discovery', status: 'Scheduled',
  meetingVariant: '', meetingLink: '', dateTime: '', followUpDate: '', notes: '',
}

const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function MeetingForm({ open, onClose, onSubmit, initial, initialAssignees, user, lockLeadId, defaultDateTime }) {
  const [form, setForm] = useState(initial || EMPTY)
  const [leads, setLeads] = useState([])
  const [leadPoc, setLeadPoc] = useState(null)
  const [assignableUsers, setAssignableUsers] = useState([])
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    leadApi.list({ pageSize: 500 }).then((r) => setLeads(r.data || [])).catch(() => {})
    usersApi.list({ team: ASSIGNABLE_TEAMS }).then((r) => setAssignableUsers(r.data || [])).catch(() => setAssignableUsers([]))
  }, [open])

  useEffect(() => {
    if (initial) {
      setForm({
        title: initial.title || '',
        leadId: initial.lead_id || '',
        assigneeIds: (initialAssignees || []).map((a) => a.user_id || a.id),
        meetingType: initial.meeting_type || 'Discovery',
        status: initial.status || 'Scheduled',
        meetingVariant: initial.meeting_variant || '',
        meetingLink: initial.meeting_link || '',
        dateTime: toLocalInput(initial.date_time),
        followUpDate: initial.follow_up_date?.slice(0, 10) || '',
        notes: initial.notes || '',
      })
    } else {
      setForm({ ...EMPTY, leadId: lockLeadId || '', dateTime: defaultDateTime || '' })
    }
  }, [initial, initialAssignees, open, lockLeadId, defaultDateTime])

  // Selected lead's POC — display-only, never editable here.
  useEffect(() => {
    if (!form.leadId) { setLeadPoc(null); return }
    leadApi.get(form.leadId)
      .then((r) => {
        const contactId = r.lead?.primary_contact_id
        const poc = contactId ? (r.contacts || []).find((c) => c.id === contactId) : null
        setLeadPoc(poc || null)
      })
      .catch(() => setLeadPoc(null))
  }, [form.leadId])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const toggleAssignee = (userId) => {
    setForm((f) => ({
      ...f,
      assigneeIds: f.assigneeIds.includes(userId)
        ? f.assigneeIds.filter((id) => id !== userId)
        : [...f.assigneeIds, userId],
    }))
  }

  const validate = () => {
    const errs = {}
    if (!form.title?.trim()) errs.title = 'Meeting name is required.'
    if (!form.leadId) errs.leadId = 'Select a lead.'
    if (!form.dateTime) errs.dateTime = 'Date & time is required.'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true)
    try {
      // Sent as the naive local wall-clock value the user picked — never run
      // through Date/toISOString here, which would silently shift the time by
      // the browser's UTC offset when it round-trips back through display.
      await onSubmit({ ...form })
    } finally {
      setSaving(false)
    }
  }

  // "Save & Add Another" — lets someone schedule several meetings back to
  // back (e.g. from the Calendar's day view) without the modal closing and
  // reopening between each one. Only offered when creating, not editing.
  // Keeps Lead/Assignees/Date so a run of same-day meetings is fast to
  // enter; clears the meeting-specific fields (title, type, notes, etc).
  const submitAndAddAnother = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true)
    try {
      const ok = await onSubmit({ ...form }, { keepOpen: true })
      if (ok === false) return
      setForm((f) => ({
        ...EMPTY,
        leadId: lockLeadId || f.leadId,
        assigneeIds: f.assigneeIds,
        dateTime: f.dateTime,
      }))
      setErrors({})
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open} onClose={onClose} title={initial ? 'Edit Meeting' : 'Create Meeting'}
      subtitle="Track an interaction with a publisher's lead" size="lg"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          {!initial && (
            <Button variant="secondary" loading={saving} onClick={submitAndAddAnother}>Save &amp; Add Another</Button>
          )}
          <Button loading={saving} onClick={submit}>{initial ? 'Save Changes' : 'Create Meeting'}</Button>
        </>
      )}
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Meeting Name" required error={errors.title} className="sm:col-span-2">
          <Input value={form.title} onChange={set('title')} placeholder="e.g. Nimbus Gaming — Kickoff" />
        </FormField>

        <FormField label="Lead" required error={errors.leadId} className="sm:col-span-2">
          <Select value={form.leadId} onChange={set('leadId')} placeholder="Select lead" disabled={!!lockLeadId}>
            {leads.map((l) => <option key={l.id} value={l.id}>{l.seller_name}</option>)}
          </Select>
        </FormField>

        {form.leadId && (
          <div className="sm:col-span-2 rounded-lg border border-ink-100 dark:border-white/10 bg-ink-50/60 dark:bg-ink-900/40 px-3 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">POC of Lead</p>
            {leadPoc ? (
              <div className="mt-1 grid grid-cols-1 gap-1 text-sm text-ink-700 dark:text-ink-200 sm:grid-cols-3">
                <p>{leadPoc.first_name} {leadPoc.last_name || ''}</p>
                <p className="text-ink-500 dark:text-ink-400">{leadPoc.poc_country || '—'}</p>
                <p className="text-ink-500 dark:text-ink-400">{leadPoc.country_code || ''} {leadPoc.contact_no || '—'}</p>
              </div>
            ) : (
              <p className="mt-1 text-sm text-ink-400">No primary contact set on this lead.</p>
            )}
          </div>
        )}

        <FormField label="Assign to User(s)" className="sm:col-span-2" hint="Select one or more">
          <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-ink-200 dark:border-white/10 p-2.5 sm:grid-cols-2 max-h-40 overflow-y-auto">
            {assignableUsers.length === 0 && <p className="text-sm text-ink-400">No eligible users found.</p>}
            {assignableUsers.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-sm text-ink-700 dark:text-ink-200">
                <input
                  type="checkbox"
                  checked={form.assigneeIds.includes(m.id)}
                  onChange={() => toggleAssignee(m.id)}
                  className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 dark:text-brand-400 focus-ring"
                />
                {m.name}{m.title ? ` · ${m.title}` : ` · ${m.team}`}
              </label>
            ))}
          </div>
        </FormField>

        <FormField label="Purpose of Meeting">
          <Select value={form.meetingType} onChange={set('meetingType')}>{MEETING_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>
        <FormField label="Status of Meeting">
          <Select value={form.status} onChange={set('status')}>{editableStatusOptions(initial?.status).map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>

        <FormField label="Meeting Variant" className="sm:col-span-2">
          <Select value={form.meetingVariant} onChange={set('meetingVariant')} placeholder="Select variant">
            {MEETING_VARIANTS.map((v) => <option key={v} value={v}>{v}</option>)}
          </Select>
        </FormField>

        {form.meetingVariant === 'Meeting Link' && (
          <FormField label="Meeting Link" className="sm:col-span-2">
            <Textarea value={form.meetingLink} onChange={set('meetingLink')} placeholder="Add once available — e.g. the TLDV recording link, after the meeting happens" rows={2} />
          </FormField>
        )}

        <FormField label="Date & Time" required error={errors.dateTime} className={form.status === 'Rescheduled' ? '' : 'sm:col-span-2'}>
          <Input type="datetime-local" value={form.dateTime} onChange={set('dateTime')} />
        </FormField>
        {form.status === 'Rescheduled' && (
          <FormField label="Follow-up Date">
            <Input type="date" value={form.followUpDate} onChange={set('followUpDate')} />
          </FormField>
        )}

        <FormField label="Notes / Context" className="sm:col-span-2" hint="Line breaks, bullet points and paragraphs are kept exactly as typed"><Textarea rows={5} value={form.notes} onChange={set('notes')} placeholder={"Context of the meeting, agenda, points discussed…\n- Point one\n- Point two"} /></FormField>
      </form>
    </Modal>
  )
}
