import React, { useEffect, useState } from 'react'
import { CalendarClock, AlertTriangle } from 'lucide-react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { meetingApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { formatDateTime } from '../../utils/date'

// Statuses where Reschedule / Cancel make sense.
export const canRescheduleMeeting = (m) => !!m && (m.status === 'Scheduled' || m.status === 'Rescheduled')
export const canCancelMeeting = canRescheduleMeeting

/** Statuses a user may pick by hand. Rescheduled and Cancelled are only set
 * through the Reschedule / Cancel Meeting actions (which ask for the new time
 * or a confirmation); the current status is always kept as an option. */
export function editableStatusOptions(current) {
  const opts = ['Scheduled', 'Completed']
  if (current && !opts.includes(current)) opts.push(current)
  return opts
}

const pad = (n) => String(n).padStart(2, '0')
const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const nowLocalInput = () => toLocalInput(new Date())

/**
 * "Reschedule Meeting" — pick the new date & time (+ optional reason).
 * On save the status becomes Rescheduled automatically, the change is noted
 * on the meeting, and every assignee is emailed the new time.
 */
export function RescheduleMeetingModal({ open, meeting, onClose, onDone }) {
  const toast = useToast()
  const [dateTime, setDateTime] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setDateTime('')
    setReason('')
    setError('')
  }, [open])

  if (!meeting) return null

  const submit = async (e) => {
    e?.preventDefault()
    if (!dateTime) { setError('Pick the new date & time.'); return }
    if (dateTime < nowLocalInput()) { setError('The new date & time must be in the future.'); return }
    setSaving(true)
    setError('')
    try {
      const res = await meetingApi.reschedule(meeting.id, { dateTime, reason })
      toast.success(res.message || 'Meeting rescheduled.')
      onClose()
      await onDone?.(res.meeting)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reschedule Meeting"
      subtitle={meeting.title}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button icon={CalendarClock} loading={saving} onClick={submit}>Reschedule</Button>
        </>
      )}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-lg border border-ink-100 dark:border-white/10 bg-ink-50/60 dark:bg-ink-900/40 px-3 py-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Currently scheduled for</p>
          <p className="mt-0.5 text-sm font-medium text-ink-800 dark:text-ink-100">{formatDateTime(meeting.date_time)}</p>
        </div>
        <FormField label="New Date & Time" required error={error}>
          <Input type="datetime-local" min={nowLocalInput()} value={dateTime} onChange={(e) => { setDateTime(e.target.value); setError('') }} autoFocus />
        </FormField>
        <FormField label="Reason / Notes" hint="Optional — saved in the meeting's notes and emailed to the assignees">
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. POC asked to move the call to next week" />
        </FormField>
        <p className="text-xs text-ink-500 dark:text-ink-400">
          Status will change to <b>Rescheduled</b> and all assigned users get an email with the new time.
        </p>
      </form>
    </Modal>
  )
}

/**
 * "Cancel Meeting" — asks once more before cancelling ("Do you really want
 * to cancel this meeting?"), with an optional reason.
 */
export function CancelMeetingDialog({ open, meeting, onClose, onDone, onReschedule }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => { if (open) setReason('') }, [open])

  if (!meeting) return null

  const confirm = async () => {
    setSaving(true)
    try {
      const res = await meetingApi.cancel(meeting.id, { reason })
      toast.success(res.message || 'Meeting cancelled.')
      onClose()
      await onDone?.(res.meeting)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="" size="md">
      <div className="flex flex-col items-center text-center">
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400">
          <AlertTriangle size={20} />
        </span>
        <h3 className="text-sm font-semibold text-ink-900 dark:text-white">Do you really want to cancel this meeting, or reschedule it?</h3>
        <p className="mt-1.5 text-sm text-ink-500 dark:text-ink-400">
          "{meeting.title}" on {formatDateTime(meeting.date_time)} will be marked <b>Cancelled</b> and the assigned users will be notified.{onReschedule ? ' To move it to another time instead, choose Reschedule Meeting.' : ''}
        </p>
      </div>
      <div className="mt-4 text-left">
        <FormField label="Reason" hint="Optional">
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is it being cancelled?" />
        </FormField>
      </div>
      <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row">
        <Button variant="secondary" className="flex-1" onClick={onClose}>No, keep it</Button>
        {onReschedule && (
          <Button variant="secondary" className="flex-1" icon={CalendarClock} onClick={() => { onClose(); onReschedule(meeting) }}>Reschedule Meeting</Button>
        )}
        <Button variant="danger" className="flex-1" loading={saving} onClick={confirm}>Yes, cancel meeting</Button>
      </div>
    </Modal>
  )
}
