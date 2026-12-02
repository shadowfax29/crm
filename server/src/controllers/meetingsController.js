import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'
import { sendMail } from '../utils/mail.js'
import { meetingScheduledEmail, meetingRescheduledEmail, meetingCancelledEmail } from '../utils/emailTemplate.js'

const APP_URL = (process.env.APP_URL || 'http://localhost:4001').replace(/\/$/, '')

export const MEETING_STATUSES = ['Scheduled', 'Completed', 'Cancelled', 'Rescheduled']
export const MEETING_TYPES = ['Intro Call', 'Discovery', 'TAM Deep-dive', 'Negotiation', 'Onboarding', 'QBR', 'Check-in']
export const MEETING_VARIANTS = ['Meeting Link', 'F2F', 'Calling']

/** The frontend's <input type="datetime-local"> gives a naive local value
 * like "2026-09-02T14:30" with no timezone info — this is a pure string
 * reformat to MySQL's "YYYY-MM-DD HH:MM:SS", never routed through Date/UTC,
 * so the stored wall-clock value always matches exactly what the user picked. */
function toMysqlDateTime(raw) {
  if (!raw) return null
  const m = String(raw).trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!m) return null
  const [, date, hh, mm, ss] = m
  return `${date} ${hh}:${mm}:${ss || '00'}`
}

/** Accepts either the new `assigneeIds` array or the old single `assigneeId`
 * string, so nothing in-flight from before the multi-assign change breaks. */
function normalizeAssigneeIds(b) {
  if (Array.isArray(b.assigneeIds)) return b.assigneeIds.filter(Boolean)
  if (b.assigneeId) return [b.assigneeId]
  return []
}

/** Replaces a meeting's full assignee list — validates every id is an
 * active user, writes the meeting_assignees rows, and keeps
 * meetings.assigned_to_id/name/team in sync with the FIRST assignee for
 * older list/filter code that only knows about a single assignee. Returns
 * the resolved assignee rows (empty array = fell back to the actor). */
async function setMeetingAssignees(meetingId, assigneeIds, actor) {
  let assignees = []
  if (assigneeIds.length) {
    const placeholders = assigneeIds.map((_, i) => `:id${i}`).join(',')
    const params = Object.fromEntries(assigneeIds.map((id, i) => [`id${i}`, id]))
    assignees = await query(
      `SELECT id, name, team, email FROM users WHERE id IN (${placeholders}) AND status = 'Active'`,
      params
    )
    if (assignees.length !== assigneeIds.length) {
      throw Object.assign(new Error('One or more selected assignees were not found.'), { status: 400 })
    }
  }

  await query('DELETE FROM meeting_assignees WHERE meeting_id = :id', { id: meetingId })
  for (const a of assignees) {
    await query(
      `INSERT INTO meeting_assignees (id, meeting_id, user_id, user_name, user_team)
       VALUES (:id, :meetingId, :userId, :userName, :userTeam)`,
      { id: newId('MTGA'), meetingId, userId: a.id, userName: a.name, userTeam: a.team }
    )
  }

  const primary = assignees[0] || null
  await query(
    `UPDATE meetings SET assigned_to_id = :uid, assigned_to_name = :uname, assigned_team = :team WHERE id = :id`,
    {
      id: meetingId,
      uid: primary ? primary.id : actor.id,
      uname: primary ? primary.name : actor.name,
      team: primary ? primary.team : actor.team,
    }
  )
  return assignees
}

/** MySQL "YYYY-MM-DD HH:MM:SS" -> "02 Sep 2026, 14:30" without ever routing
 * through Date/UTC, so the emailed time always matches the wall-clock value
 * the meeting was actually scheduled for (see toMysqlDateTime above). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function formatMysqlDateTimeLabel(mysqlDateTime) {
  const m = String(mysqlDateTime || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/)
  if (!m) return mysqlDateTime || ''
  const [, yyyy, mm, dd, hh, min] = m
  return `${dd} ${MONTHS[Number(mm) - 1]} ${yyyy}, ${hh}:${min}`
}

/** Best-effort "you've been scheduled" email to each assignee — never blocks
 * or fails the request; degrades silently (see mail.js) when SMTP isn't
 * configured, same as every other transactional email in this app. */
async function notifyAssignees(assignees, { id, title, leadName, dateTime }) {
  const dateTimeLabel = formatMysqlDateTimeLabel(dateTime)
  const meetingUrl = `${APP_URL}/#/meetings/${id}`
  await Promise.all(
    (assignees || [])
      .filter((a) => a.email)
      .map((a) => {
        const { html, text } = meetingScheduledEmail({ name: a.name, title, leadName, dateTimeLabel, meetingUrl })
        return sendMail({ to: a.email, subject: `Meeting scheduled: ${title}`, html, text }).catch(() => ({ sent: false }))
      })
  )
}

/** No two meetings at the exact same date_time can share an assignee —
 * throws a 409 naming whoever's double-booked. `excludeMeetingId` lets an
 * edit re-check without tripping over the meeting's own existing row. */
async function assertNoOverlap(assigneeIds, dateTime, excludeMeetingId) {
  if (!assigneeIds.length) return
  const placeholders = assigneeIds.map((_, i) => `:id${i}`).join(',')
  const params = { dateTime, ...Object.fromEntries(assigneeIds.map((id, i) => [`id${i}`, id])) }
  let sql = `
    SELECT DISTINCT ma.user_name FROM meeting_assignees ma
    JOIN meetings m2 ON m2.id = ma.meeting_id
    WHERE ma.user_id IN (${placeholders}) AND m2.date_time = :dateTime AND m2.status != 'Cancelled'
  `
  if (excludeMeetingId) {
    sql += ' AND m2.id != :excludeMeetingId'
    params.excludeMeetingId = excludeMeetingId
  }
  const conflicts = await query(sql, params)
  if (conflicts.length) {
    const names = conflicts.map((r) => r.user_name).join(', ')
    const verb = conflicts.length === 1 ? 'already has' : 'already have'
    throw Object.assign(new Error(`${names} ${verb} another meeting at this date & time.`), { status: 409 })
  }
}

export const listMeetings = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { q, status, meetingType, meetingVariant, leadId, assignedToId, team, from, to } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (q) {
    where += ' AND (m.title LIKE :q OR m.id LIKE :q)'
    params.q = `%${q}%`
  }
  if (status) { where += ' AND m.status = :status'; params.status = status }
  if (meetingType) { where += ' AND m.meeting_type = :meetingType'; params.meetingType = meetingType }
  if (meetingVariant) { where += ' AND m.meeting_variant = :meetingVariant'; params.meetingVariant = meetingVariant }
  if (leadId) { where += ' AND m.lead_id = :leadId'; params.leadId = leadId }
  if (assignedToId) {
    where += ' AND EXISTS (SELECT 1 FROM meeting_assignees ma WHERE ma.meeting_id = m.id AND ma.user_id = :assignedToId)'
    params.assignedToId = assignedToId
  }
  if (team) { where += ' AND m.assigned_team = :team'; params.team = team }
  if (from) { where += ' AND m.date_time >= :from'; params.from = from }
  if (to) { where += ' AND m.date_time <= :to'; params.to = `${to} 23:59:59` }

  const countRows = await query(`SELECT COUNT(*) AS total FROM meetings m ${where}`, params)
  const total = countRows[0]?.total || 0

  const rows = await query(
    `SELECT m.*, l.seller_name AS lead_name,
      ct.first_name AS poc_first_name, ct.last_name AS poc_last_name,
      ct.poc_country AS poc_country, ct.contact_no AS poc_contact_no, ct.country_code AS poc_country_code,
      (SELECT GROUP_CONCAT(ma.user_name SEPARATOR ', ') FROM meeting_assignees ma WHERE ma.meeting_id = m.id) AS assignee_names
     FROM meetings m
     LEFT JOIN leads l ON l.id = m.lead_id
     LEFT JOIN contacts ct ON ct.id = m.contact_id
     ${where}
     ORDER BY m.date_time DESC
     LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  const facets = {
    statuses: MEETING_STATUSES,
    meetingTypes: MEETING_TYPES,
    meetingVariants: MEETING_VARIANTS,
  }

  res.json({ data: rows, facets, ...paginationMeta(total, page, pageSize) })
})

export const getMeeting = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query(
    `SELECT m.*, l.seller_name AS lead_name, l.comment AS lead_context
     FROM meetings m LEFT JOIN leads l ON l.id = m.lead_id
     WHERE m.id = :id LIMIT 1`,
    { id }
  )
  if (!rows.length) return res.status(404).json({ error: 'Meeting not found' })
  const meeting = rows[0]

  const pocRows = meeting.contact_id
    ? await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: meeting.contact_id })
    : []
  const assignees = await query(
    'SELECT * FROM meeting_assignees WHERE meeting_id = :id ORDER BY created_at ASC',
    { id }
  )
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'Meeting' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id }
  )
  res.json({ meeting, poc: pocRows[0] || null, assignees, activities })
})

/** Creates a meeting against a Lead — the Lead's own primary contact becomes
 * the meeting's POC automatically (frozen at creation time, not editable
 * here), and assignment (one or more users, checkbox-picked) happens
 * directly in this form rather than via a separate post-creation Assign action. */
export const createMeeting = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'create') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  const title = String(b.title || '').trim()
  if (!title) return res.status(400).json({ error: 'Meeting name is required.' })
  if (!b.leadId) return res.status(400).json({ error: 'Lead is required.' })
  const dateTime = toMysqlDateTime(b.dateTime)
  if (!dateTime) return res.status(400).json({ error: 'Date & time is required.' })

  const leadRows = await query(
    'SELECT id, seller_name, company_id, primary_contact_id FROM leads WHERE id = :id LIMIT 1',
    { id: b.leadId }
  )
  if (!leadRows.length) return res.status(404).json({ error: 'Lead not found.' })
  const lead = leadRows[0]

  const variant = MEETING_VARIANTS.includes(b.meetingVariant) ? b.meetingVariant : null
  // Not required at creation — for a "Meeting Link" variant, the real link
  // (e.g. a TLDV recording) typically isn't known until after the meeting
  // happens, so it's filled in later via an edit.
  const meetingLink = String(b.meetingLink || '').trim()

  const assigneeIds = normalizeAssigneeIds(b)
  await assertNoOverlap(assigneeIds, dateTime, null)

  const id = newId('TM-MTG')
  await query(
    `INSERT INTO meetings (
      id, title, lead_id, contact_id, meeting_type, meeting_variant, meeting_link,
      status, date_time, follow_up_date, notes,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :title, :leadId, :contactId, :meetingType, :meetingVariant, :meetingLink,
      :status, :dateTime, :followUpDate, :notes,
      :uid, :uname, :uid, :uname, :uteam
    )`,
    {
      id,
      title,
      leadId: lead.id,
      contactId: lead.primary_contact_id || null,
      meetingType: MEETING_TYPES.includes(b.meetingType) ? b.meetingType : null,
      meetingVariant: variant,
      meetingLink: variant === 'Meeting Link' ? meetingLink : null,
      status: MEETING_STATUSES.includes(b.status) ? b.status : 'Scheduled',
      dateTime,
      followUpDate: b.followUpDate || null,
      notes: b.notes || null,
      uid: req.user.id,
      uname: req.user.name,
      uteam: req.user.team,
    }
  )

  const assignees = await setMeetingAssignees(id, assigneeIds, req.user)

  await logActivity({
    module: 'Meeting', recordId: id, recordLabel: title,
    action: 'created', detail: `${req.user.name} scheduled meeting "${title}" for lead "${lead.seller_name}"`, user: req.user,
  })
  if (assignees.length) {
    await logActivity({
      module: 'Meeting', recordId: id, recordLabel: title,
      action: 'assigned', detail: `${req.user.name} assigned meeting "${title}" to ${assignees.map((a) => a.name).join(', ')}`, user: req.user,
    })
  }
  // Cross-reference so this shows up in the Lead's own Activity History too.
  await logActivity({
    module: 'Lead', recordId: lead.id, recordLabel: lead.seller_name,
    action: 'updated', detail: `${req.user.name} logged meeting "${title}"`, user: req.user,
  })

  await notifyAssignees(assignees, { id, title, leadName: lead.seller_name, dateTime })

  const rows = await query('SELECT * FROM meetings WHERE id = :id', { id })
  res.status(201).json({ meeting: rows[0], assignees })
})

export const updateMeeting = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM meetings WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Meeting not found' })
  const current = existing[0]
  const b = req.body || {}
  const title = String(b.title || '').trim()
  if (!title) return res.status(400).json({ error: 'Meeting name is required.' })
  const dateTime = toMysqlDateTime(b.dateTime)
  if (!dateTime) return res.status(400).json({ error: 'Date & time is required.' })

  let leadId = current.lead_id
  let contactId = current.contact_id
  if (b.leadId && b.leadId !== current.lead_id) {
    const leadRows = await query(
      'SELECT id, primary_contact_id FROM leads WHERE id = :id LIMIT 1',
      { id: b.leadId }
    )
    if (!leadRows.length) return res.status(404).json({ error: 'Lead not found.' })
    leadId = leadRows[0].id
    contactId = leadRows[0].primary_contact_id || null
  }

  const variant = b.meetingVariant !== undefined
    ? (MEETING_VARIANTS.includes(b.meetingVariant) ? b.meetingVariant : null)
    : current.meeting_variant
  // Not required — see createMeeting for why (TLDV-style links land after the
  // meeting happens, via a later edit, not at creation time).
  const meetingLink = variant === 'Meeting Link' ? String(b.meetingLink ?? current.meeting_link ?? '').trim() : null

  // Overlap check runs against whichever assignee list is in effect after
  // this save — the new one if the caller is changing it, otherwise whoever
  // is already assigned (a pure date/time move still has to respect them).
  const assigneeIdsForCheck = (b.assigneeIds !== undefined || b.assigneeId !== undefined)
    ? normalizeAssigneeIds(b)
    : (await query('SELECT user_id FROM meeting_assignees WHERE meeting_id = :id', { id })).map((r) => r.user_id)
  await assertNoOverlap(assigneeIdsForCheck, dateTime, id)

  // Moving a still-Scheduled meeting to another date/time IS a reschedule —
  // status follows automatically unless the user picked a status themselves.
  let nextStatus = b.status !== undefined ? (MEETING_STATUSES.includes(b.status) ? b.status : current.status) : current.status
  if (dateTime !== current.date_time && current.status === 'Scheduled' && nextStatus === 'Scheduled') nextStatus = 'Rescheduled'

  await query(
    `UPDATE meetings SET
      title = :title, lead_id = :leadId, contact_id = :contactId,
      meeting_type = :meetingType, meeting_variant = :meetingVariant, meeting_link = :meetingLink,
      status = :status, date_time = :dateTime, follow_up_date = :followUpDate, notes = :notes,
      updated_at = NOW()
     WHERE id = :id`,
    {
      id,
      title,
      leadId,
      contactId,
      meetingType: b.meetingType !== undefined ? (MEETING_TYPES.includes(b.meetingType) ? b.meetingType : null) : current.meeting_type,
      meetingVariant: variant,
      meetingLink,
      status: nextStatus,
      dateTime,
      followUpDate: b.followUpDate ?? current.follow_up_date,
      notes: b.notes ?? current.notes,
    }
  )

  // Only replace assignees if the caller actually sent an assignee field —
  // an edit that doesn't touch assignment shouldn't wipe it.
  if (b.assigneeIds !== undefined || b.assigneeId !== undefined) {
    await setMeetingAssignees(id, normalizeAssigneeIds(b), req.user)
  }

  await logActivity({
    module: 'Meeting', recordId: id, recordLabel: title,
    action: 'updated', detail: `${req.user.name} updated meeting "${title}"`, user: req.user,
  })

  // Rescheduled to a different date/time — re-notify whoever's currently
  // assigned, same as a fresh create, so no one shows up for the old slot.
  if (dateTime !== current.date_time) {
    const currentAssignees = await query(
      `SELECT u.id, u.name, u.email FROM meeting_assignees ma
       JOIN users u ON u.id = ma.user_id WHERE ma.meeting_id = :id`,
      { id }
    )
    const leadRows = await query('SELECT seller_name FROM leads WHERE id = :id LIMIT 1', { id: leadId })
    await notifyAssignees(currentAssignees, { id, title, leadName: leadRows[0]?.seller_name, dateTime })
  }

  const rows = await query('SELECT * FROM meetings WHERE id = :id', { id })
  res.json({ meeting: rows[0] })
})

export const deleteMeeting = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'delete') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM meetings WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Meeting not found' })
  const meeting = rows[0]

  await query('DELETE FROM meeting_assignees WHERE meeting_id = :id', { id })
  await query('DELETE FROM meetings WHERE id = :id', { id })
  await logActivity({
    module: 'Meeting', recordId: id, recordLabel: meeting.title,
    action: 'deleted', detail: `${req.user.name} deleted meeting "${meeting.title}"`, user: req.user,
  })
  res.json({ ok: true, message: `Meeting "${meeting.title}" deleted.` })
})

/** Reassign — accepts `assigneeIds` (array, checkbox-picked) and replaces
 * the meeting's entire assignee list. */
export const assignMeeting = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const assigneeIds = normalizeAssigneeIds(req.body || {})
  if (!assigneeIds.length) return res.status(400).json({ error: 'Select at least one user.' })

  const rows = await query('SELECT * FROM meetings WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Meeting not found' })
  const meeting = rows[0]

  const assignees = await setMeetingAssignees(id, assigneeIds, req.user)
  await logActivity({
    module: 'Meeting', recordId: id, recordLabel: meeting.title,
    action: 'assigned', detail: `${req.user.name} assigned meeting "${meeting.title}" to ${assignees.map((a) => a.name).join(', ')}`, user: req.user,
  })

  const updated = await query('SELECT * FROM meetings WHERE id = :id', { id })
  res.json({ meeting: updated[0], assignees })
})

// Timestamped, append-only notes on a meeting — same pattern as lead_notes:
// anyone with view access can add one, only the author (or Root) can edit theirs.
export const listMeetingNotes = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const notes = await query('SELECT * FROM meeting_notes WHERE meeting_id = :id ORDER BY created_at DESC', { id: req.params.id })
  res.json({ data: notes })
})

export const createMeetingNote = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const body = String(req.body?.body || '').trim()
  if (!body) return res.status(400).json({ error: 'Note text is required.' })
  const meetingId = req.params.id
  const meetingRows = await query('SELECT id, title FROM meetings WHERE id = :id LIMIT 1', { id: meetingId })
  if (!meetingRows.length) return res.status(404).json({ error: 'Meeting not found' })

  const id = newId('NOTE')
  await query(
    `INSERT INTO meeting_notes (id, meeting_id, body, created_by_id, created_by_name, created_by_team)
     VALUES (:id, :meetingId, :body, :uid, :uname, :team)`,
    { id, meetingId, body, uid: req.user.id, uname: req.user.name, team: req.user.team }
  )
  await logActivity({
    module: 'Meeting', recordId: meetingId, recordLabel: meetingRows[0].title,
    action: 'updated', detail: `${req.user.name} added a note`, user: req.user,
  })
  const rows = await query('SELECT * FROM meeting_notes WHERE id = :id', { id })
  res.status(201).json({ note: rows[0] })
})

export const updateMeetingNote = asyncHandler(async (req, res) => {
  const noteRows = await query('SELECT * FROM meeting_notes WHERE id = :id AND meeting_id = :meetingId LIMIT 1', {
    id: req.params.noteId, meetingId: req.params.id,
  })
  if (!noteRows.length) return res.status(404).json({ error: 'Note not found' })
  const note = noteRows[0]
  if (note.created_by_id !== req.user.id && !req.user.isRoot) {
    return res.status(403).json({ error: 'Only the author can edit this note.' })
  }
  const body = String(req.body?.body || '').trim()
  if (!body) return res.status(400).json({ error: 'Note text is required.' })

  await query('UPDATE meeting_notes SET body = :body, updated_at = NOW() WHERE id = :id', { id: note.id, body })
  const rows = await query('SELECT * FROM meeting_notes WHERE id = :id', { id: note.id })
  res.json({ note: rows[0] })
})

// ---------------------------------------------------------------------------
// Reschedule / Cancel — dedicated actions (buttons on the meeting page and the
// meetings list) instead of hand-editing the status dropdown. Both keep a
// trail: an activity entry, a note on the meeting (with the reason, if given)
// and an email to every assignee.

const CLOSED_STATUSES = ['Completed', 'Cancelled']
const MAX_REASON = 2000

async function loadMeetingForAction(id) {
  const rows = await query(
    `SELECT m.*, l.seller_name AS lead_name FROM meetings m LEFT JOIN leads l ON l.id = m.lead_id WHERE m.id = :id LIMIT 1`,
    { id }
  )
  return rows[0] || null
}

async function meetingAssigneesWithEmail(id) {
  return query(
    `SELECT u.id, u.name, u.email FROM meeting_assignees ma JOIN users u ON u.id = ma.user_id WHERE ma.meeting_id = :id`,
    { id }
  )
}

async function addSystemNote(meetingId, body, user) {
  await query(
    `INSERT INTO meeting_notes (id, meeting_id, body, created_by_id, created_by_name, created_by_team)
     VALUES (:id, :meetingId, :body, :uid, :uname, :team)`,
    { id: newId('NOTE'), meetingId, body, uid: user.id, uname: user.name, team: user.team }
  )
}

function emailEach(people, build, subject) {
  return Promise.all(
    (people || []).filter((p) => p.email).map((p) => {
      const { html, text } = build(p)
      return sendMail({ to: p.email, subject, html, text }).catch(() => ({ sent: false }))
    })
  )
}

/** POST /meetings/:id/reschedule  { dateTime, reason? }
 * Moves the meeting to a new future date/time and sets status = Rescheduled. */
export const rescheduleMeeting = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const meeting = await loadMeetingForAction(id)
  if (!meeting) return res.status(404).json({ error: 'Meeting not found' })
  if (CLOSED_STATUSES.includes(meeting.status)) {
    return res.status(400).json({ error: `A ${meeting.status.toLowerCase()} meeting can't be rescheduled.` })
  }
  const b = req.body || {}
  const dateTime = toMysqlDateTime(b.dateTime)
  if (!dateTime) return res.status(400).json({ error: 'New date & time is required.' })
  if (dateTime === meeting.date_time) return res.status(400).json({ error: 'Pick a date & time different from the current one.' })
  const [{ past }] = await query('SELECT :dt < NOW() AS past', { dt: dateTime })
  if (Number(past)) return res.status(400).json({ error: 'The new date & time must be in the future.' })
  const reason = String(b.reason || '').trim().slice(0, MAX_REASON)

  const assigneeIds = (await query('SELECT user_id FROM meeting_assignees WHERE meeting_id = :id', { id })).map((r) => r.user_id)
  await assertNoOverlap(assigneeIds, dateTime, id)

  await query(
    `UPDATE meetings SET date_time = :dt, status = 'Rescheduled', updated_at = NOW() WHERE id = :id`,
    { id, dt: dateTime }
  )

  const oldLabel = formatMysqlDateTimeLabel(meeting.date_time)
  const newLabel = formatMysqlDateTimeLabel(dateTime)
  await addSystemNote(id, `Rescheduled: ${oldLabel} → ${newLabel}${reason ? `\nReason: ${reason}` : ''}`, req.user)
  await logActivity({
    module: 'Meeting', recordId: id, recordLabel: meeting.title,
    action: 'updated', detail: `${req.user.name} rescheduled meeting "${meeting.title}" from ${oldLabel} to ${newLabel}${reason ? ` — ${reason}` : ''}`, user: req.user,
  })
  if (meeting.lead_id) {
    await logActivity({
      module: 'Lead', recordId: meeting.lead_id, recordLabel: meeting.lead_name,
      action: 'updated', detail: `${req.user.name} rescheduled meeting "${meeting.title}" to ${newLabel}`, user: req.user,
    })
  }

  const meetingUrl = `${APP_URL}/#/meetings/${id}`
  await emailEach(
    await meetingAssigneesWithEmail(id),
    (p) => meetingRescheduledEmail({
      name: p.name, title: meeting.title, leadName: meeting.lead_name,
      oldDateTimeLabel: oldLabel, dateTimeLabel: newLabel, reason, meetingUrl,
    }),
    `Meeting rescheduled: ${meeting.title}`
  )

  const rows = await query('SELECT * FROM meetings WHERE id = :id', { id })
  res.json({ meeting: rows[0], message: `Meeting rescheduled to ${newLabel}.` })
})

/** POST /meetings/:id/cancel  { reason? } — sets status = Cancelled. */
export const cancelMeeting = asyncHandler(async (req, res) => {
  if (!can(req.user, 'meetings', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const meeting = await loadMeetingForAction(id)
  if (!meeting) return res.status(404).json({ error: 'Meeting not found' })
  if (meeting.status === 'Cancelled') return res.status(400).json({ error: 'This meeting is already cancelled.' })
  if (meeting.status === 'Completed') return res.status(400).json({ error: "A completed meeting can't be cancelled." })
  const reason = String((req.body || {}).reason || '').trim().slice(0, MAX_REASON)

  await query(`UPDATE meetings SET status = 'Cancelled', updated_at = NOW() WHERE id = :id`, { id })

  const label = formatMysqlDateTimeLabel(meeting.date_time)
  await addSystemNote(id, `Meeting cancelled (was scheduled for ${label})${reason ? `\nReason: ${reason}` : ''}`, req.user)
  await logActivity({
    module: 'Meeting', recordId: id, recordLabel: meeting.title,
    action: 'updated', detail: `${req.user.name} cancelled meeting "${meeting.title}"${reason ? ` — ${reason}` : ''}`, user: req.user,
  })
  if (meeting.lead_id) {
    await logActivity({
      module: 'Lead', recordId: meeting.lead_id, recordLabel: meeting.lead_name,
      action: 'updated', detail: `${req.user.name} cancelled meeting "${meeting.title}"`, user: req.user,
    })
  }

  const meetingUrl = `${APP_URL}/#/meetings/${id}`
  await emailEach(
    await meetingAssigneesWithEmail(id),
    (p) => meetingCancelledEmail({ name: p.name, title: meeting.title, leadName: meeting.lead_name, dateTimeLabel: label, reason, meetingUrl }),
    `Meeting cancelled: ${meeting.title}`
  )

  const rows = await query('SELECT * FROM meetings WHERE id = :id', { id })
  res.json({ meeting: rows[0], message: 'Meeting cancelled.' })
})
