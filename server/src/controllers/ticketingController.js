/**
 * Ticketing module — CRM-native controller.
 * Operates against tkt_* tables in tapmind_crm.
 * Auth: CRM's authRequired + can(). No separate ticketing backend needed.
 */
import { query, getConnection } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import multer from 'multer'
import path from 'path'
import { fileURLToPath } from 'url'
import { randomBytes } from 'crypto'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const uploadDir = path.join(__dirname, '../../uploads/tickets')

const tktStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname)
    cb(null, `${Date.now()}-${randomBytes(6).toString('hex')}${ext}`)
  },
})
export const tktUploadMiddleware = multer({ storage: tktStorage, limits: { fileSize: 20 * 1024 * 1024 } }).array('files', 10)

const ok = (res, data) => res.json({ success: true, response: data })
const fail = (res, status, msg) => res.status(status).json({ error: msg })

// ── Permission helpers ────────────────────────────────────────────────────────

function requireAny(user, ...checks) {
  if (user.isRoot) return true
  return checks.some(([mod, act]) => can(user, mod, act))
}

// ── User lookup helper ────────────────────────────────────────────────────────

async function userInfo(userId) {
  const rows = await query('SELECT id, name, email FROM users WHERE id = :id LIMIT 1', { id: userId })
  return rows[0] || null
}

async function userTeams(userId) {
  const rows = await query(
    `SELECT t.id, t.name, m.privilege FROM tkt_team t
     JOIN tkt_team_member m ON m.team_id = t.id
     WHERE m.user_id = :uid AND m.active = 1 AND t.active = 1`,
    { uid: userId }
  )
  return rows
}

// ── me ───────────────────────────────────────────────────────────────────────

export const getMe = asyncHandler(async (req, res) => {
  const u = req.user
  const teams = await userTeams(u.id)
  const isAgent = u.isRoot || can(u, 'tkt_inbox', 'view') || teams.length > 0
  ok(res, {
    userId: u.id, name: u.name, email: u.email,
    isAdmin: u.isRoot || (can(u, 'tkt_teams', 'edit') && can(u, 'tkt_categories', 'edit')),
    isAgent,
    teams: teams.map((t) => ({ id: t.id, name: t.name, privilege: t.privilege, isLead: t.privilege === 'LEAD' || t.privilege === 'ADMIN' })),
    away: false, ownedCategories: [],
  })
})

// ── catalog ──────────────────────────────────────────────────────────────────

export const getCatalog = asyncHandler(async (req, res) => {
  if (!requireAny(req.user, ['tkt_new', 'create'], ['tkt_my', 'view'])) return fail(res, 403, 'Forbidden')
  const cats = await query(
    `SELECT c.id, c.name, c.prefix, s.id AS sub_id, s.name AS sub_name,
            f.id AS f_id, f.field_key, f.label, f.field_type, f.required, f.options
     FROM tkt_category c
     LEFT JOIN tkt_subcategory s ON s.category_id = c.id AND s.active = 1
     LEFT JOIN tkt_field f ON f.subcategory_id = s.id
     WHERE c.active = 1
     ORDER BY c.name, s.sort_order, f.sort_order`
  )
  // Group into category → subcategory → fields
  const catMap = new Map()
  for (const r of cats) {
    if (!catMap.has(r.id)) catMap.set(r.id, { id: r.id, name: r.name, prefix: r.prefix, subs: new Map() })
    const cat = catMap.get(r.id)
    if (r.sub_id && !cat.subs.has(r.sub_id)) {
      cat.subs.set(r.sub_id, { id: r.sub_id, categoryId: r.id, name: r.sub_name, fields: [] })
    }
    if (r.f_id) {
      const sub = cat.subs.get(r.sub_id)
      sub.fields.push({
        key: r.field_key, label: r.label, type: r.field_type,
        required: !!r.required, options: r.options ? JSON.parse(r.options) : [],
      })
    }
  }
  const categories = []
  const types = []
  for (const cat of catMap.values()) {
    categories.push({ id: cat.id, name: cat.name })
    for (const sub of cat.subs.values()) {
      types.push({ id: sub.id, categoryId: cat.id, categoryName: cat.name, name: sub.name, fields: sub.fields })
    }
  }
  ok(res, { chooseDepartment: false, chooseAssignee: false, types, categories, departments: [] })
})

// ── Routing helper ────────────────────────────────────────────────────────────

async function resolveTeam(categoryId, subcategoryId, fieldValues, priority) {
  // Check routing rules first
  const rules = await query(
    `SELECT id, conditions, team_id FROM tkt_route_rule
     WHERE category_id = :cid AND active = 1 ORDER BY position`,
    { cid: categoryId }
  )
  for (const rule of rules) {
    const conditions = JSON.parse(rule.conditions)
    let matched = true
    for (const cond of conditions) {
      let val
      if (cond.type === 'subcategory') val = String(subcategoryId)
      else if (cond.type === 'priority') val = priority || 'MEDIUM'
      else if (cond.type === 'field') val = fieldValues?.[cond.key] || ''
      const matches = val === cond.value
      if ((cond.op === 'is' && !matches) || (cond.op === 'is_not' && matches)) { matched = false; break }
    }
    if (matched) return rule.team_id
  }
  // Fall back to subcategory default team, then category default team
  const sub = await query('SELECT default_team_id FROM tkt_subcategory WHERE id = :id LIMIT 1', { id: subcategoryId })
  if (sub[0]?.default_team_id) return sub[0].default_team_id
  const cat = await query('SELECT default_team_id FROM tkt_category WHERE id = :id LIMIT 1', { id: categoryId })
  return cat[0]?.default_team_id || null
}

// ── Create ticket ─────────────────────────────────────────────────────────────

export const createTicket = asyncHandler(async (req, res) => {
  const { subcategoryId, subject, description, priority = 'MEDIUM', teamId, assigneeId, fields } = req.body
  if (!subcategoryId || !subject || !description) return fail(res, 400, 'subcategoryId, subject and description are required.')

  const sub = await query(
    'SELECT s.id, s.category_id FROM tkt_subcategory s WHERE s.id = :id AND s.active = 1 LIMIT 1',
    { id: subcategoryId }
  )
  if (!sub.length) return fail(res, 400, 'Invalid subcategory.')
  const categoryId = sub[0].category_id

  // Use a transaction to safely allocate an atomic ticket key
  const conn = await getConnection()
  let ticketKey, insertId
  try {
    await conn.beginTransaction()
    const [catRows] = await conn.execute('SELECT prefix, next_no FROM tkt_category WHERE id = ? FOR UPDATE', [categoryId])
    if (!catRows.length) { await conn.rollback(); conn.release(); return fail(res, 400, 'Category not found.') }
    ticketKey = `${catRows[0].prefix}-${catRows[0].next_no}`
    await conn.execute('UPDATE tkt_category SET next_no = next_no + 1 WHERE id = ?', [categoryId])
    const resolvedTeam = teamId || (await resolveTeam(categoryId, subcategoryId, fields, priority))
    const [result] = await conn.execute(
      `INSERT INTO tkt_ticket
       (ticket_key, category_id, subcategory_id, team_id, requester_id, assignee_id,
        subject, description, priority, status, field_values, source, first_opened_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, 'WEB', NOW())`,
      [ticketKey, categoryId, subcategoryId, resolvedTeam || null, req.user.id, assigneeId || null,
       subject.trim(), description.trim(), priority, fields ? JSON.stringify(fields) : null]
    )
    insertId = result.insertId
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    conn.release()
    throw err
  }
  conn.release()
  ok(res, { key: ticketKey, id: insertId })
})

// ── Ticket list helpers ───────────────────────────────────────────────────────

function buildListSql(where, params, page = 1, size = 25) {
  const offset = (page - 1) * size
  return {
    sql: `SELECT t.ticket_key, t.subject, t.status, t.priority, t.created_at, t.updated_at,
                 c.name AS category, s.name AS subcategory,
                 tm.name AS team_name,
                 u.name AS requester, u.email AS requester_email,
                 a.name AS assignee, t.assignee_id
          FROM tkt_ticket t
          JOIN tkt_category c ON c.id = t.category_id
          JOIN tkt_subcategory s ON s.id = t.subcategory_id
          LEFT JOIN tkt_team tm ON tm.id = t.team_id
          LEFT JOIN users u ON u.id = t.requester_id
          LEFT JOIN users a ON a.id = t.assignee_id
          WHERE ${where}
          ORDER BY t.updated_at DESC LIMIT ${size} OFFSET ${offset}`,
    countSql: `SELECT COUNT(*) AS n FROM tkt_ticket t WHERE ${where}`,
    params,
  }
}

function mapTicketRow(r) {
  return {
    key: r.ticket_key, subject: r.subject, status: r.status, priority: r.priority,
    category: r.category, subcategory: r.subcategory,
    team: r.team_name || null,
    requester: r.requester, requesterEmail: r.requester_email,
    assignee: r.assignee || null, assigneeId: r.assignee_id || null,
    createdAt: r.created_at, updatedAt: r.updated_at,
  }
}

export const listMine = asyncHandler(async (req, res) => {
  const { status, q, page = 1, size = 25 } = req.query
  const params = { uid: req.user.id }
  let where = 't.requester_id = :uid'
  if (status) { where += ' AND t.status = :status'; params.status = status }
  if (q) { where += ' AND (t.subject LIKE :q OR t.ticket_key LIKE :q)'; params.q = `%${q}%` }

  const { sql, countSql } = buildListSql(where, params, Number(page), Number(size))
  const [tickets, counts] = await Promise.all([
    query(sql, params), query(countSql, params),
  ])
  ok(res, { tickets: tickets.map(mapTicketRow), total: counts[0].n, page: Number(page), size: Number(size) })
})

export const listInbox = asyncHandler(async (req, res) => {
  const { view = 'all', status, q, page = 1, size = 25, teamId } = req.query

  const teams = req.user.isRoot ? [] : await userTeams(req.user.id)
  const isAdmin = req.user.isRoot || (can(req.user, 'tkt_teams', 'edit') && can(req.user, 'tkt_categories', 'edit'))
  let scopeWhere = '1=1'
  const scopeParams = {}

  if (!isAdmin) {
    if (!teams.length && !req.user.isRoot) {
      return ok(res, { tickets: [], total: 0, counts: {}, page: Number(page), size: Number(size) })
    }
    if (teams.length) {
      const teamIds = teams.map((t) => t.id).join(',')
      scopeWhere = `(t.team_id IN (${teamIds}) OR t.assignee_id = :uid)`
      scopeParams.uid = req.user.id
    }
  }

  if (teamId) { scopeWhere += ' AND t.team_id = :teamId'; scopeParams.teamId = teamId }

  const done = `('RESOLVED','CLOSED','SPAM')`
  const viewConditions = {
    all:        `${scopeWhere} AND t.status <> 'SPAM'`,
    new:        `${scopeWhere} AND t.status = 'OPEN' AND t.first_response_at IS NULL`,
    unassigned: `${scopeWhere} AND t.assignee_id IS NULL AND t.team_id IS NOT NULL AND t.status NOT IN ${done}`,
    unanswered: `${scopeWhere} AND t.status = 'OPEN'`,
    assigned:   `t.assignee_id = :uid AND t.status NOT IN ${done}`,
    triage:     `${scopeWhere} AND t.team_id IS NULL AND t.status NOT IN ${done}`,
    pending:    `${scopeWhere} AND t.status = 'PENDING'`,
    answered:   `${scopeWhere} AND t.status = 'ANSWERED'`,
    resolved:   `${scopeWhere} AND t.status = 'RESOLVED'`,
    closed:     `${scopeWhere} AND t.status = 'CLOSED'`,
    spam:       `${scopeWhere} AND t.status = 'SPAM'`,
  }

  // Always bind uid for the 'assigned' view
  const countParams = { ...scopeParams, uid: req.user.id }

  // Compute counts for all views
  const viewCounts = {}
  await Promise.all(Object.entries(viewConditions).map(async ([name, cond]) => {
    const rows = await query(`SELECT COUNT(*) AS n FROM tkt_ticket t WHERE ${cond}`, countParams)
    viewCounts[name] = Number(rows[0].n)
  }))

  const chosenCond = viewConditions[view] ?? viewConditions.all
  const params = { ...countParams }
  let where = chosenCond
  if (status) { where += ' AND t.status = :status'; params.status = status }
  if (q) { where += ' AND (t.subject LIKE :q OR t.ticket_key LIKE :q)'; params.q = `%${q}%` }

  const { sql } = buildListSql(where, params, Number(page), Number(size))
  const tickets = await query(sql, params)
  ok(res, { tickets: tickets.map(mapTicketRow), total: viewCounts[view] ?? 0, counts: viewCounts, page: Number(page), size: Number(size) })
})

// ── Single ticket ─────────────────────────────────────────────────────────────

export const getTicket = asyncHandler(async (req, res) => {
  if (!requireAny(req.user, ['tkt_my', 'view'], ['tkt_inbox', 'view'])) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const rows = await query(
    `SELECT t.*, c.name AS cat_name, c.id AS cat_id, s.name AS sub_name, s.id AS sub_id,
            tm.id AS team_id, tm.name AS team_name, tm.lead_user_id,
            u.id AS req_id, u.name AS req_name, u.email AS req_email,
            a.id AS asgn_id, a.name AS asgn_name
     FROM tkt_ticket t
     JOIN tkt_category c ON c.id = t.category_id
     JOIN tkt_subcategory s ON s.id = t.subcategory_id
     LEFT JOIN tkt_team tm ON tm.id = t.team_id
     LEFT JOIN users u ON u.id = t.requester_id
     LEFT JOIN users a ON a.id = t.assignee_id
     WHERE t.ticket_key = :key LIMIT 1`,
    { key }
  )
  if (!rows.length) return fail(res, 404, 'Ticket not found.')
  const t = rows[0]

  const isRequester = t.requester_id === req.user.id
  const isAgent = req.user.isRoot || can(req.user, 'tkt_inbox', 'view') || can(req.user, 'tkt_teams', 'view')
  if (!isRequester && !isAgent) return fail(res, 403, 'Forbidden')

  const messages = await query(
    `SELECT m.id, m.kind, m.body, m.created_at AS at,
            u.id AS author_id, u.name AS author
     FROM tkt_message m
     LEFT JOIN users u ON u.id = m.author_id
     WHERE m.ticket_id = :tid ORDER BY m.id`,
    { tid: t.id }
  )

  // Field definitions for this subcategory
  const fieldDefs = await query(
    'SELECT field_key AS `key`, label, field_type AS type, required, options FROM tkt_field WHERE subcategory_id = :sid ORDER BY sort_order',
    { sid: t.sub_id }
  )
  const fieldValues = t.field_values ? JSON.parse(t.field_values) : {}
  const fields = fieldDefs.map((f) => ({ ...f, required: !!f.required, options: f.options ? JSON.parse(f.options) : [], value: fieldValues[f.key] ?? null }))

  // Transitions (what status changes are allowed)
  const statusFlow = {
    OPEN:     ['PENDING', 'ANSWERED', 'RESOLVED', 'CLOSED', 'SPAM'],
    PENDING:  ['OPEN', 'ANSWERED', 'RESOLVED', 'CLOSED'],
    ANSWERED: ['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'],
    RESOLVED: ['OPEN', 'CLOSED'],
    CLOSED:   [],
    SPAM:     ['OPEN'],
  }
  const transitions = (statusFlow[t.status] || []).map((s) => ({
    to: s, needs: s === 'RESOLVED' ? 'resolution' : undefined,
  }))

  // Team members for assignment
  const teamMembers = t.team_id ? await query(
    `SELECT u.id AS userId, u.name, m.privilege, 0 AS open, 8 AS limit
     FROM tkt_team_member m JOIN users u ON u.id = m.user_id
     WHERE m.team_id = :tid AND m.active = 1`, { tid: t.team_id }
  ) : []

  ok(res, {
    key: t.ticket_key, subject: t.subject, description: t.description,
    status: t.status, priority: t.priority,
    category: { id: t.cat_id, name: t.cat_name },
    subcategory: { id: t.sub_id, name: t.sub_name },
    team: t.team_id ? { id: t.team_id, name: t.team_name, leadUserId: t.lead_user_id } : null,
    requester: { id: t.req_id, name: t.req_name, email: t.req_email, department: null, manager: null },
    assignee: t.asgn_id ? { id: t.asgn_id, name: t.asgn_name } : null,
    fields,
    messages: messages.map((m) => ({ id: m.id, kind: m.kind, body: m.body, at: m.at, authorId: m.author_id, author: m.author, attachments: [] })),
    createdAt: t.created_at, updatedAt: t.updated_at,
    firstResponseAt: t.first_response_at, resolvedAt: t.resolved_at, closedAt: t.closed_at, resolutionNote: t.resolution_note,
    permissions: {
      isRequester, isAgent, canReply: isMine && t.status !== 'CLOSED',
      canNote: isAgent, canReopen: isMine && ['RESOLVED', 'CLOSED'].includes(t.status),
      canSetPriority: isAgent, canTake: isAgent && !t.assignee_id,
      canAssign: isAgent, canHandOver: isAgent, canRoute: isAgent,
      canTransfer: isAgent, canRecategorize: isAgent,
      transitions: isAgent ? transitions : [],
    },
    teamMembers, routeTeams: [], transferTeams: [], watchers: [], timer: { totalSecs: 0, running: false, since: null, laps: [], paused: false, note: '' },
  })
})

// ── Reply ─────────────────────────────────────────────────────────────────────

export const replyTicket = asyncHandler(async (req, res) => {
  const { key } = req.params
  const { body } = req.body
  if (!body?.trim()) return fail(res, 400, 'body is required.')

  const t = await query('SELECT id, requester_id, status, first_response_at FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  const ticket = t[0]

  const isRequester = ticket.requester_id === req.user.id
  const isAgent = req.user.isRoot || can(req.user, 'tkt_inbox', 'edit') || can(req.user, 'tkt_teams', 'view')
  if (!isRequester && !isAgent) return fail(res, 403, 'Forbidden')

  const kind = isAgent ? 'REPLY' : 'REPLY'
  await query(
    'INSERT INTO tkt_message (ticket_id, author_id, kind, body) VALUES (:tid, :uid, :kind, :body)',
    { tid: ticket.id, uid: req.user.id, kind, body: body.trim() }
  )

  const updates = { status: isAgent ? 'ANSWERED' : 'OPEN' }
  if (isAgent && !ticket.first_response_at) updates.first_response_at = new Date()
  await query('UPDATE tkt_ticket SET status = :status, updated_at = NOW() WHERE id = :tid', { status: updates.status, tid: ticket.id })

  res.json({ success: true })
})

// ── Note (internal) ───────────────────────────────────────────────────────────

export const addNote = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_inbox', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const { body } = req.body
  if (!body?.trim()) return fail(res, 400, 'body is required.')
  const t = await query('SELECT id, status FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  if (t[0].status === 'CLOSED' || t[0].status === 'SPAM') return fail(res, 409, 'Ticket is closed.')
  await query(
    'INSERT INTO tkt_message (ticket_id, author_id, kind, body) VALUES (:tid, :uid, :kind, :body)',
    { tid: t[0].id, uid: req.user.id, kind: 'NOTE', body: body.trim() }
  )
  await query('UPDATE tkt_ticket SET updated_at = NOW() WHERE id = :tid', { tid: t[0].id })
  res.json({ success: true })
})

// ── Transfer to another team ────────────────────────────────────────────────

export const transferTicket = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_inbox', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const { teamId, reason } = req.body
  if (!teamId) return fail(res, 400, 'teamId is required.')
  const t = await query('SELECT id, status, team_id FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  if (t[0].status === 'CLOSED' || t[0].status === 'SPAM') return fail(res, 409, 'Ticket is closed.')
  const tm = await query('SELECT id, name FROM tkt_team WHERE id = :id AND active = 1 LIMIT 1', { id: teamId })
  if (!tm.length) return fail(res, 400, 'Team not found.')
  await query('UPDATE tkt_ticket SET team_id = :tid, assignee_id = NULL, updated_at = NOW() WHERE id = :id', { tid: teamId, id: t[0].id })
  if (reason?.trim()) {
    await query('INSERT INTO tkt_message (ticket_id, author_id, kind, body) VALUES (:tid, :uid, :kind, :body)',
      { tid: t[0].id, uid: req.user.id, kind: 'SYSTEM', body: `Transferred to ${tm[0].name}${reason.trim() ? `: ${reason.trim()}` : ''}` })
  }
  res.json({ success: true })
})

// ── Status change ─────────────────────────────────────────────────────────────

export const changeStatus = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_inbox', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const { status, text } = req.body
  const VALID = ['OPEN', 'PENDING', 'ANSWERED', 'RESOLVED', 'CLOSED', 'SPAM']
  if (!VALID.includes(status)) return fail(res, 400, 'Invalid status.')

  const t = await query('SELECT id FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')

  const extra = {}
  if (status === 'RESOLVED') { extra.resolved_at = new Date(); if (text) extra.resolution_note = text }
  if (status === 'CLOSED') extra.closed_at = new Date()

  await query(
    `UPDATE tkt_ticket SET status = :status, updated_at = NOW()
     ${extra.resolved_at ? ', resolved_at = :resolved_at' : ''}
     ${extra.closed_at ? ', closed_at = :closed_at' : ''}
     ${extra.resolution_note !== undefined ? ', resolution_note = :note' : ''}
     WHERE id = :tid`,
    { status, tid: t[0].id, resolved_at: extra.resolved_at, closed_at: extra.closed_at, note: extra.resolution_note }
  )
  if (text) await query('INSERT INTO tkt_message (ticket_id, author_id, kind, body) VALUES (:tid, :uid, :kind, :body)',
    { tid: t[0].id, uid: req.user.id, kind: 'SYSTEM', body: text })

  res.json({ success: true })
})

// ── Priority ──────────────────────────────────────────────────────────────────

export const setPriority = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_inbox', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const { priority } = req.body
  if (!['URGENT', 'HIGH', 'MEDIUM', 'LOW'].includes(priority)) return fail(res, 400, 'Invalid priority.')
  const t = await query('SELECT id FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  await query('UPDATE tkt_ticket SET priority = :priority, updated_at = NOW() WHERE id = :tid', { priority, tid: t[0].id })
  res.json({ success: true })
})

// ── Assign ────────────────────────────────────────────────────────────────────

export const assignTicket = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_inbox', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const { userId } = req.body
  const t = await query('SELECT id FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  await query('UPDATE tkt_ticket SET assignee_id = :uid, updated_at = NOW() WHERE id = :tid', { uid: userId || null, tid: t[0].id })
  res.json({ success: true })
})

export const takeTicket = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_inbox', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const t = await query('SELECT id FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  await query('UPDATE tkt_ticket SET assignee_id = :uid, updated_at = NOW() WHERE id = :tid', { uid: req.user.id, tid: t[0].id })
  res.json({ success: true })
})

// ── Reopen ────────────────────────────────────────────────────────────────────

export const reopenTicket = asyncHandler(async (req, res) => {
  if (!requireAny(req.user, ['tkt_my', 'edit'], ['tkt_inbox', 'edit'])) return fail(res, 403, 'Forbidden')
  const { key } = req.params
  const { reason } = req.body
  const t = await query('SELECT id, requester_id, status FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  if (!['RESOLVED', 'CLOSED'].includes(t[0].status)) return fail(res, 409, 'Ticket is not resolved or closed.')
  await query('UPDATE tkt_ticket SET status = \'OPEN\', resolved_at = NULL, closed_at = NULL, updated_at = NOW() WHERE id = :tid', { tid: t[0].id })
  if (reason) await query('INSERT INTO tkt_message (ticket_id, author_id, kind, body) VALUES (:tid, :uid, :kind, :body)',
    { tid: t[0].id, uid: req.user.id, kind: 'SYSTEM', body: reason })
  res.json({ success: true })
})

// ── History ───────────────────────────────────────────────────────────────────

export const getHistory = asyncHandler(async (req, res) => {
  const { key } = req.params
  const t = await query('SELECT id FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  const events = await query(
    `SELECT e.id, e.event_type AS type, e.actor_kind AS kind, e.old_value AS old, e.new_value AS next,
            e.details, e.created_at AS at, u.name AS actor
     FROM tkt_event e LEFT JOIN users u ON u.id = e.actor_user_id
     WHERE e.ticket_id = :tid ORDER BY e.id`,
    { tid: t[0].id }
  )
  const periods = await query(
    `SELECT p.id, p.status, p.started_at AS \`from\`, p.ended_at AS \`to\`, p.ended_because AS endedBecause,
            u.name AS assignee, tt.name AS team
     FROM tkt_period p
     LEFT JOIN users u ON u.id = p.assignee_id
     LEFT JOIN tkt_team tt ON tt.id = p.team_id
     WHERE p.ticket_id = :tid ORDER BY p.id`,
    { tid: t[0].id }
  )
  ok(res, { chain: { ok: true, events: events.length, brokenAt: null }, events, periods })
})

// ── Settings: Categories ──────────────────────────────────────────────────────

export const listCategories = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_categories', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const cats = await query(
    `SELECT c.*, (SELECT COUNT(*) FROM tkt_ticket t WHERE t.category_id = c.id) AS ticketCount
     FROM tkt_category c ORDER BY c.name`
  )
  const subs = await query('SELECT * FROM tkt_subcategory ORDER BY sort_order, name')
  const fields = await query('SELECT * FROM tkt_field ORDER BY sort_order')
  const catTeams = await query('SELECT ct.category_id, t.id, t.name FROM tkt_category_team ct JOIN tkt_team t ON t.id = ct.team_id')
  const rules = await query('SELECT r.*, t.name AS team_name FROM tkt_route_rule r JOIN tkt_team t ON t.id = r.team_id ORDER BY r.position')

  const result = cats.map((c) => ({
    id: c.id, name: c.name, prefix: c.prefix, description: c.description, active: !!c.active,
    departmentId: null, departmentName: null, ownerUserId: c.owner_user_id, ownerName: null,
    defaultTeamId: c.default_team_id, ticketCount: c.ticketCount,
    teams: catTeams.filter((ct) => ct.category_id === c.id).map((ct) => ({ id: ct.id, name: ct.name })),
    subcategories: subs.filter((s) => s.category_id === c.id).map((s) => ({
      id: s.id, name: s.name, active: !!s.active, sortOrder: s.sort_order,
      defaultTeamId: s.default_team_id, skill: s.skill,
      counts: { total: 0, open: 0, resolved: 0, pending: 0 },
      fields: fields.filter((f) => f.subcategory_id === s.id).map((f) => ({
        key: f.field_key, label: f.label, type: f.field_type, required: !!f.required,
        options: f.options ? JSON.parse(f.options) : [],
      })),
    })),
    rules: rules.filter((r) => r.category_id === c.id).map((r) => ({
      id: r.id, name: r.name, teamId: r.team_id, teamName: r.team_name, active: !!r.active,
      conditions: JSON.parse(r.conditions),
    })),
  }))
  ok(res, result)
})

export const saveCategory = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_categories', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { id } = req.params
  const { name, prefix, description, ownerUserId, defaultTeamId, active = true, teamIds = [] } = req.body
  if (!name || !prefix) return fail(res, 400, 'name and prefix are required.')

  if (id) {
    await query(
      'UPDATE tkt_category SET name=:name, prefix=:prefix, description=:desc, owner_user_id=:owner, default_team_id=:dteam, active=:active WHERE id=:id',
      { name, prefix, desc: description || null, owner: ownerUserId || null, dteam: defaultTeamId || null, active: active ? 1 : 0, id }
    )
    await query('DELETE FROM tkt_category_team WHERE category_id = :id', { id })
    for (const tid of teamIds) await query('INSERT IGNORE INTO tkt_category_team (category_id, team_id) VALUES (:cid, :tid)', { cid: id, tid })
    ok(res, { id: Number(id) })
  } else {
    const r = await query(
      'INSERT INTO tkt_category (name, prefix, description, owner_user_id, default_team_id, active) VALUES (:name, :prefix, :desc, :owner, :dteam, :active)',
      { name, prefix, desc: description || null, owner: ownerUserId || null, dteam: defaultTeamId || null, active: active ? 1 : 0 }
    )
    const catId = r.insertId
    for (const tid of teamIds) await query('INSERT IGNORE INTO tkt_category_team (category_id, team_id) VALUES (:cid, :tid)', { cid: catId, tid })
    ok(res, { id: catId })
  }
})

export const saveSubcategory = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_categories', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { cid, sid } = req.params
  const { name, active = true, sortOrder = 0, defaultTeamId, skill } = req.body
  if (!name) return fail(res, 400, 'name is required.')
  if (sid) {
    await query('UPDATE tkt_subcategory SET name=:name, active=:active, sort_order=:so, default_team_id=:dteam, skill=:skill WHERE id=:id',
      { name, active: active ? 1 : 0, so: sortOrder, dteam: defaultTeamId || null, skill: skill || null, id: sid })
    ok(res, { id: Number(sid) })
  } else {
    const r = await query('INSERT INTO tkt_subcategory (category_id, name, active, sort_order, default_team_id, skill) VALUES (:cid, :name, :active, :so, :dteam, :skill)',
      { cid, name, active: active ? 1 : 0, so: sortOrder, dteam: defaultTeamId || null, skill: skill || null })
    ok(res, { id: r.insertId })
  }
})

export const setSubcategoryFields = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_categories', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { sid } = req.params
  const { fields = [] } = req.body
  await query('DELETE FROM tkt_field WHERE subcategory_id = :sid', { sid })
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]
    await query(
      'INSERT INTO tkt_field (subcategory_id, field_key, label, field_type, required, options, sort_order) VALUES (:sid, :key, :label, :type, :req, :opts, :so)',
      { sid, key: f.key, label: f.label, type: f.type || 'TEXT', req: f.required ? 1 : 0, opts: f.options?.length ? JSON.stringify(f.options) : null, so: i }
    )
  }
  ok(res, true)
})

export const deleteSubcategory = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_categories', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  await query('DELETE FROM tkt_field WHERE subcategory_id = :sid', { sid: req.params.sid })
  await query('DELETE FROM tkt_subcategory WHERE id = :sid', { sid: req.params.sid })
  ok(res, { deleted: true })
})

export const setCategoryRules = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_categories', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { cid } = req.params
  const { rules = [] } = req.body
  await query('DELETE FROM tkt_route_rule WHERE category_id = :cid', { cid })
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i]
    await query(
      'INSERT INTO tkt_route_rule (category_id, position, name, conditions, team_id, active) VALUES (:cid, :pos, :name, :conds, :tid, :active)',
      { cid, pos: i, name: r.name, conds: JSON.stringify(r.conditions), tid: r.teamId, active: r.active !== false ? 1 : 0 }
    )
  }
  ok(res, true)
})

// ── Settings: Teams ───────────────────────────────────────────────────────────

export const listTeams = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_teams', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const teams = await query(`
    SELECT t.*, u.name AS lead_name,
           (SELECT COUNT(*) FROM tkt_ticket tk WHERE tk.team_id = t.id AND tk.status NOT IN ('RESOLVED','CLOSED','SPAM')) AS openTickets
    FROM tkt_team t LEFT JOIN users u ON u.id = t.lead_user_id ORDER BY t.name`)
  const members = await query(
    `SELECT m.team_id, m.user_id, m.privilege, m.active, m.skills, m.away,
            u.name, u.email,
            (SELECT COUNT(*) FROM tkt_ticket tk WHERE tk.assignee_id = m.user_id AND tk.status NOT IN ('RESOLVED','CLOSED','SPAM')) AS open
     FROM tkt_team_member m JOIN users u ON u.id = m.user_id`)
  const catTeams = await query('SELECT ct.team_id, c.id, c.name FROM tkt_category_team ct JOIN tkt_category c ON c.id = ct.category_id')

  const result = teams.map((t) => ({
    id: t.id, name: t.name, leadUserId: t.lead_user_id, leadName: t.lead_name,
    assignmentMethod: t.assignment_method, maxOpen: t.max_open, active: !!t.active,
    openTickets: t.openTickets, departmentId: null, departmentName: null, primaryDepartmentName: null, leadLocked: false,
    categories: catTeams.filter((ct) => ct.team_id === t.id).map((ct) => ({ id: ct.id, name: ct.name })),
    members: members.filter((m) => m.team_id === t.id).map((m) => ({
      userId: m.user_id, name: m.name, email: m.email, privilege: m.privilege,
      active: !!m.active, open: m.open, away: !!m.away,
      skills: m.skills ? JSON.parse(m.skills) : [], source: 'MANUAL', excluded: false,
    })),
  }))
  ok(res, result)
})

export const saveTeam = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { id } = req.params
  const { name, leadUserId, assignmentMethod = 'MANUAL', maxOpen = 8, active = true, categoryIds = [] } = req.body
  if (!name) return fail(res, 400, 'name is required.')
  let teamId = Number(id)

  if (id) {
    await query('UPDATE tkt_team SET name=:name, lead_user_id=:lead, assignment_method=:method, max_open=:max, active=:active WHERE id=:id',
      { name, lead: leadUserId || null, method: assignmentMethod, max: maxOpen, active: active ? 1 : 0, id })
  } else {
    const r = await query('INSERT INTO tkt_team (name, lead_user_id, assignment_method, max_open, active) VALUES (:name, :lead, :method, :max, :active)',
      { name, lead: leadUserId || null, method: assignmentMethod, max: maxOpen, active: active ? 1 : 0 })
    teamId = r.insertId
  }
  // Update category associations
  await query('DELETE FROM tkt_category_team WHERE team_id = :tid', { tid: teamId })
  for (const cid of categoryIds) await query('INSERT IGNORE INTO tkt_category_team (category_id, team_id) VALUES (:cid, :tid)', { cid, tid: teamId })
  ok(res, { id: teamId })
})

export const setTeamMembers = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { id } = req.params
  const { members = [] } = req.body
  for (const m of members) {
    await query(
      `INSERT INTO tkt_team_member (team_id, user_id, privilege, active, skills)
       VALUES (:tid, :uid, :priv, :active, :skills)
       ON DUPLICATE KEY UPDATE privilege=:priv, active=:active, skills=:skills`,
      { tid: id, uid: m.userId, priv: m.privilege || 'ASSOCIATE', active: m.active !== false ? 1 : 0, skills: m.skills?.length ? JSON.stringify(m.skills) : null }
    )
  }
  ok(res, true)
})

export const getTeamMembers = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_inbox', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const rows = await query(
    `SELECT u.id AS userId, u.name, u.email, m.privilege,
            (SELECT COUNT(*) FROM tkt_ticket t WHERE t.assignee_id = u.id AND t.status NOT IN ('RESOLVED','CLOSED','SPAM')) AS open,
            8 AS \`limit\`
     FROM tkt_team_member m JOIN users u ON u.id = m.user_id
     WHERE m.team_id = :tid AND m.active = 1`, { tid: req.params.id }
  )
  ok(res, rows)
})

export const addTeamMember = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { id, userId } = req.params
  const { privilege = 'ASSOCIATE' } = req.body
  await query(
    `INSERT INTO tkt_team_member (team_id, user_id, privilege, active)
     VALUES (:tid, :uid, :priv, 1)
     ON DUPLICATE KEY UPDATE privilege=:priv, active=1`,
    { tid: id, uid: userId, priv: privilege }
  )
  ok(res, true)
})

export const removeTeamMember = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { id, userId } = req.params
  await query('UPDATE tkt_team_member SET active=0 WHERE team_id=:tid AND user_id=:uid', { tid: id, uid: userId })
  ok(res, true)
})

export const deleteTeam = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  await query('DELETE FROM tkt_category_team WHERE team_id = :id', { id: req.params.id })
  await query('DELETE FROM tkt_team_member WHERE team_id = :id', { id: req.params.id })
  await query('DELETE FROM tkt_team WHERE id = :id', { id: req.params.id })
  ok(res, { deleted: true })
})

// ── Settings: Users (picker) ──────────────────────────────────────────────────

export const searchUsers = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_teams', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { q = '' } = req.query
  const rows = await query(
    `SELECT id, name, email, team AS department FROM users
     WHERE status = 'Active' AND (name LIKE :q OR email LIKE :q) ORDER BY name LIMIT 30`,
    { q: `%${q}%` }
  )
  ok(res, rows)
})

// ── Report ────────────────────────────────────────────────────────────────────

export const getReport = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_report', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { from, to, teamId, status, priority, assigneeId, unassigned, q } = req.query

  const now = new Date()
  const fromDate = from || new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
  const toDate = to || now.toISOString().slice(0, 10)

  const params = { from: fromDate + ' 00:00:00', to: toDate + ' 23:59:59' }
  let where = 't.created_at BETWEEN :from AND :to'
  if (teamId) { where += ' AND t.team_id = :teamId'; params.teamId = teamId }
  if (status) { where += ' AND t.status = :status'; params.status = status }
  if (priority) { where += ' AND t.priority = :priority'; params.priority = priority }
  if (assigneeId) { where += ' AND t.assignee_id = :assigneeId'; params.assigneeId = assigneeId }
  if (unassigned === '1') where += ' AND t.assignee_id IS NULL'
  if (q) { where += ' AND (t.subject LIKE :q OR t.ticket_key LIKE :q)'; params.q = `%${q}%` }

  const totalsRaw = await query(
    `SELECT
       COUNT(*) AS raised,
       SUM(t.status = 'OPEN') AS open,
       SUM(t.status = 'RESOLVED') AS resolved,
       SUM(t.status = 'CLOSED') AS closed,
       SUM(t.status = 'SPAM') AS spam,
       SUM(t.assignee_id IS NULL AND t.status = 'OPEN') AS unassigned,
       AVG(TIMESTAMPDIFF(MINUTE, t.created_at, t.first_response_at)) AS avgFirstResponseMin,
       AVG(TIMESTAMPDIFF(HOUR, t.created_at, t.resolved_at)) AS avgResolutionHours
     FROM tkt_ticket t WHERE ${where}`, params
  )
  const totals = totalsRaw[0]

  const [byStatus, byPriority, byTeam, byAgent, byCategory, byRequester, perDay, oldestOpen] = await Promise.all([
    query(`SELECT t.status AS name, COUNT(*) AS total FROM tkt_ticket t WHERE ${where} GROUP BY t.status ORDER BY total DESC`, params),
    query(`SELECT t.priority AS name, COUNT(*) AS total FROM tkt_ticket t WHERE ${where} GROUP BY t.priority ORDER BY FIELD(t.priority,'URGENT','HIGH','MEDIUM','LOW')`, params),
    query(
      `SELECT COALESCE(tm.name,'Unassigned') AS name, COUNT(*) AS total,
              SUM(t.status='OPEN') AS open, SUM(t.status IN ('RESOLVED','CLOSED')) AS resolved,
              ROUND(AVG(TIMESTAMPDIFF(MINUTE,t.created_at,t.first_response_at))) AS avgReplyMin
       FROM tkt_ticket t LEFT JOIN tkt_team tm ON tm.id=t.team_id WHERE ${where}
       GROUP BY tm.name ORDER BY total DESC`, params
    ),
    query(
      `SELECT COALESCE(u.name,'Unassigned') AS name, COUNT(*) AS total,
              SUM(t.status='OPEN') AS open,
              ROUND(AVG(TIMESTAMPDIFF(MINUTE,t.created_at,t.first_response_at))) AS avgReplyMin
       FROM tkt_ticket t LEFT JOIN users u ON u.id=t.assignee_id WHERE ${where}
       GROUP BY u.name ORDER BY total DESC LIMIT 20`, params
    ),
    query(
      `SELECT COALESCE(sc.name,'Unknown') AS name, COUNT(*) AS total
       FROM tkt_ticket t LEFT JOIN tkt_subcategory sc ON sc.id=t.subcategory_id WHERE ${where}
       GROUP BY sc.name ORDER BY total DESC LIMIT 15`, params
    ),
    query(
      `SELECT COALESCE(u.name,u.email,'Unknown') AS name, COUNT(*) AS total
       FROM tkt_ticket t LEFT JOIN users u ON u.id=t.requester_id WHERE ${where}
       GROUP BY COALESCE(u.name,u.email) ORDER BY total DESC LIMIT 10`, params
    ),
    query(
      `SELECT DATE(t.created_at) AS day, COUNT(*) AS total
       FROM tkt_ticket t WHERE ${where} GROUP BY DATE(t.created_at) ORDER BY day`, params
    ),
    query(
      `SELECT t.ticket_key AS \`key\`, t.subject, t.created_at,
              COALESCE(tm.name,'Unassigned') AS team, t.status,
              DATEDIFF(NOW(),t.created_at) AS ageDays
       FROM tkt_ticket t LEFT JOIN tkt_team tm ON tm.id=t.team_id
       WHERE t.status='OPEN' AND t.created_at BETWEEN :from AND :to
       ORDER BY t.created_at ASC LIMIT 10`, params
    ),
  ])

  const teams = await query('SELECT id, name FROM tkt_team WHERE active = 1 ORDER BY name')
  const agents = await query('SELECT id, name FROM users WHERE status = \'Active\' ORDER BY name')

  ok(res, {
    from: fromDate, to: toDate, teamId: teamId || null, teams, agents,
    totals: {
      raised: Number(totals.raised), open: Number(totals.open), resolved: Number(totals.resolved),
      closed: Number(totals.closed), spam: Number(totals.spam), unassigned: Number(totals.unassigned),
      pending: Number(totals.open),
      resolvedPercent: totals.raised > 0 ? Math.round((Number(totals.resolved) + Number(totals.closed)) / totals.raised * 100) : 0,
      avgFirstResponseMin: totals.avgFirstResponseMin ? Math.round(totals.avgFirstResponseMin) : null,
      avgResolutionHours: totals.avgResolutionHours ? Math.round(totals.avgResolutionHours * 10) / 10 : null,
    },
    byStatus, byPriority, byTeam, byAgent, byCategory, byRequester,
    perDay: perDay.map((r) => ({ day: r.day, total: Number(r.total) })),
    oldestOpen,
  })
})

// ── Settings: Roles ──────────────────────────────────────────────────────────

export const listRoles = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_roles', 'view') && !can(req.user, 'tkt_teams', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const roles = await query('SELECT * FROM tkt_role ORDER BY id')
  const userCounts = await query(
    'SELECT role_id, COUNT(*) AS cnt FROM tkt_user_role GROUP BY role_id'
  )
  const countMap = Object.fromEntries(userCounts.map((r) => [r.role_id, Number(r.cnt)]))
  ok(res, roles.map((r) => ({
    ...r,
    permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions,
    userCount: countMap[r.id] || 0,
  })))
})

export const saveRole = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_roles', 'edit') && !can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { id } = req.params
  const { name, description, permissions, active } = req.body
  if (!name?.trim()) return fail(res, 400, 'Name is required.')
  const permsJson = JSON.stringify(permissions || {})
  if (id) {
    await query(
      'UPDATE tkt_role SET name=:name, description=:desc, permissions=:perms, active=:active WHERE id=:id',
      { name, desc: description || null, perms: permsJson, active: active ? 1 : 0, id }
    )
    const r = await query('SELECT * FROM tkt_role WHERE id=:id', { id })
    ok(res, { ...r[0], permissions: permissions || {} })
  } else {
    const result = await query(
      'INSERT INTO tkt_role (name, description, permissions, active) VALUES (:name, :desc, :perms, 1)',
      { name, desc: description || null, perms: permsJson }
    )
    ok(res, { id: result.insertId, name, description, permissions: permissions || {}, active: 1, system_role: 0, userCount: 0 })
  }
})

export const deleteRole = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_roles', 'edit') && !can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const r = await query('SELECT system_role FROM tkt_role WHERE id=:id LIMIT 1', { id: req.params.id })
  if (!r.length) return fail(res, 404, 'Role not found.')
  if (r[0].system_role) return fail(res, 400, 'Cannot delete a system role.')
  await query('DELETE FROM tkt_user_role WHERE role_id=:id', { id: req.params.id })
  await query('DELETE FROM tkt_role WHERE id=:id', { id: req.params.id })
  ok(res, { deleted: true })
})

export const allUserRoles = asyncHandler(async (req, res) => {
  if (!can(req.user, 'access', 'view') && !can(req.user, 'tkt_roles', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const rows = await query('SELECT user_id, role_id FROM tkt_user_role')
  ok(res, rows)
})

export const listRoleUsers = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_roles', 'view') && !can(req.user, 'tkt_teams', 'view') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const rows = await query(
    `SELECT ur.user_id AS id, ur.role_id AS roleId, ur.created_at AS assignedAt,
            u.name, u.email, u.team AS department
     FROM tkt_user_role ur JOIN users u ON u.id = ur.user_id
     WHERE ur.role_id = :rid ORDER BY u.name`,
    { rid: req.params.id }
  )
  ok(res, rows)
})

export const setUserRole = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_roles', 'edit') && !can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  const { userId, id: roleId } = req.params
  const u = await query('SELECT id, name, email, team FROM users WHERE id = :uid LIMIT 1', { uid: userId })
  if (!u.length) return fail(res, 404, 'User not found.')
  const role = await query('SELECT id FROM tkt_role WHERE id = :rid LIMIT 1', { rid: roleId })
  if (!role.length) return fail(res, 404, 'Role not found.')
  await query(
    'INSERT INTO tkt_user_role (user_id, role_id) VALUES (:uid, :rid) ON DUPLICATE KEY UPDATE role_id = :rid',
    { uid: userId, rid: roleId }
  )
  ok(res, { id: userId, roleId: Number(roleId), name: u[0].name, email: u[0].email, department: u[0].team })
})

export const removeUserRole = asyncHandler(async (req, res) => {
  if (!can(req.user, 'tkt_roles', 'edit') && !can(req.user, 'tkt_teams', 'edit') && !req.user.isRoot) return fail(res, 403, 'Forbidden')
  await query('DELETE FROM tkt_user_role WHERE user_id = :uid', { uid: req.params.userId })
  ok(res, { removed: true })
})

// ── Attachments ───────────────────────────────────────────────────────────────

export const uploadAttachments = asyncHandler(async (req, res) => {
  const { key } = req.params
  const t = await query('SELECT id FROM tkt_ticket WHERE ticket_key = :key LIMIT 1', { key })
  if (!t.length) return fail(res, 404, 'Ticket not found.')
  if (!req.files?.length) return fail(res, 400, 'No files uploaded.')

  const saved = []
  for (const f of req.files) {
    const r = await query(
      'INSERT INTO tkt_attachment (ticket_id, stored_name, original_name, mime, size, uploaded_by, created_at) VALUES (:tid, :stored, :orig, :mime, :size, :uid, NOW(3))',
      { tid: t[0].id, stored: f.filename, orig: f.originalname, mime: f.mimetype, size: f.size, uid: req.user.id }
    )
    saved.push({ id: r.insertId, name: f.originalname, url: `/uploads/tickets/${f.filename}`, size: f.size, mime: f.mimetype })
  }
  ok(res, saved)
})
