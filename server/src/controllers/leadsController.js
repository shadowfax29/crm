import multer from 'multer'
import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { LEAD_COLUMNS_BY_TEAM } from '../utils/constants.js'
import { parseBaWorkbook, insertBaLeads } from '../services/bulkUploadService.js'
import { runDailyPocDistribution } from '../services/distributionService.js'
import { newId } from '../utils/id.js'

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } })
export const uploadMiddleware = upload.single('file')

function scopeClause(user) {
  if (user.isRoot || user.team === 'BA') {
    return { sql: '1=1', params: {} }
  }
  if (user.team === 'POC') {
    return {
      sql: '(poc_user_id = :uid OR assigned_to_id = :uid)',
      params: { uid: user.id },
    }
  }
  if (user.team === 'Outreach') {
    if (user.isTeamLead) {
      return {
        sql: `(status IN ('Sourced','Outreach','Meeting Scheduled','Calling','Follow-up')
              OR outreach_user_id = :uid OR assigned_to_id = :uid
              OR assigned_team = 'Outreach')`,
        params: { uid: user.id },
      }
    }
    return {
      sql: '(outreach_user_id = :uid OR assigned_to_id = :uid)',
      params: { uid: user.id },
    }
  }
  if (user.team === 'Calling') {
    return {
      sql: `(status = 'Calling' OR calling_user_id = :uid OR assigned_to_id = :uid)`,
      params: { uid: user.id },
    }
  }
  if (user.team === 'SD') {
    return {
      sql: '(sdm_user_id = :uid OR sda_user_id = :uid OR assigned_to_id = :uid)',
      params: { uid: user.id },
    }
  }
  return { sql: 'assigned_to_id = :uid', params: { uid: user.id } }
}

function pickColumns(lead, user) {
  const cols = LEAD_COLUMNS_BY_TEAM[user.team]
  if (!cols || user.isRoot || user.team === 'BA') return lead
  const out = { id: lead.id, status: lead.status }
  cols.forEach((k) => {
    if (k in lead) out[k] = lead[k]
  })
  // Always include assignment helpers for UI
  out.assigned_to_name = lead.assigned_to_name
  out.poc_user_name = lead.poc_user_name
  out.outreach_user_name = lead.outreach_user_name
  out.created_at = lead.created_at
  return out
}

export const listLeads = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'view')) return res.status(403).json({ error: 'Forbidden' })
  const scope = scopeClause(req.user)
  const { status, q } = req.query
  let sql = `SELECT * FROM leads WHERE ${scope.sql}`
  const params = { ...scope.params }
  if (status) {
    sql += ' AND status = :status'
    params.status = status
  }
  if (q) {
    sql += ' AND (seller_name LIKE :q OR app_name LIKE :q OR domain_bundle_id LIKE :q)'
    params.q = `%${q}%`
  }
  sql += ' ORDER BY created_at DESC LIMIT 500'
  const rows = await query(sql, params)
  res.json({
    columns: LEAD_COLUMNS_BY_TEAM[req.user.team] || 'all',
    data: rows.map((r) => pickColumns(r, req.user)),
  })
})

export const getLead = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'view')) return res.status(403).json({ error: 'Forbidden' })
  const rows = await query('SELECT * FROM leads WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!rows.length) return res.status(404).json({ error: 'Lead not found' })
  const lead = rows[0]
  // Scope check for non-root/BA
  if (!req.user.isRoot && req.user.team !== 'BA') {
    const scope = scopeClause(req.user)
    const check = await query(`SELECT id FROM leads WHERE id = :id AND (${scope.sql}) LIMIT 1`, {
      id: req.params.id,
      ...scope.params,
    })
    if (!check.length) return res.status(403).json({ error: 'Not allowed to view this lead' })
  }
  const contacts = await query('SELECT * FROM contacts WHERE lead_id = :id ORDER BY created_at DESC', {
    id: lead.id,
  })
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'Lead' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id: lead.id }
  )
  res.json({ lead, contacts, activities })
})

export const bulkUpload = asyncHandler(async (req, res) => {
  if (!(req.user.isRoot || req.user.team === 'BA') || !can(req.user, 'leads', 'create')) {
    return res.status(403).json({ error: 'Only BA / Root can bulk upload Master Data.' })
  }
  if (!req.file) return res.status(400).json({ error: 'Upload an Excel file (.xlsx).' })

  const { records, errors: parseErrors } = parseBaWorkbook(req.file.buffer)
  if (!records.length) {
    return res.status(400).json({ error: 'No valid BA rows found (need Seller Name).', parseErrors })
  }

  const result = await insertBaLeads(records, req.user, req.file.originalname)
  res.status(201).json({
    message: `Uploaded ${result.success} leads into Master Data.`,
    parseErrors,
    ...result,
  })
})

export const distributeNow = asyncHandler(async (req, res) => {
  if (!req.user.isRoot && req.user.team !== 'BA') {
    return res.status(403).json({ error: 'Only BA / Root can run distribution.' })
  }
  const result = await runDailyPocDistribution()
  res.json(result)
})

export const markSourced = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'edit')) return res.status(403).json({ error: 'Forbidden' })
  const leadId = req.params.id
  const contacts = await query('SELECT id FROM contacts WHERE lead_id = :id', { id: leadId })
  if (!contacts.length) {
    return res.status(400).json({ error: 'Add at least one contact before marking Sourced.' })
  }

  await query(
    `UPDATE leads SET status = 'Sourced', sourced_at = NOW(),
       assigned_team = 'Outreach', updated_at = NOW()
     WHERE id = :id`,
    { id: leadId }
  )
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Lead', :recordId, :label, 'updated', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      recordId: leadId,
      label: leadId,
      detail: 'Lead marked Sourced — available to Outreach BD',
      actor: req.user.name,
      actorId: req.user.id,
    }
  )
  const rows = await query('SELECT * FROM leads WHERE id = :id', { id: leadId })
  res.json({ lead: rows[0] })
})

export const assignToSd = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'edit')) return res.status(403).json({ error: 'Forbidden' })
  const { sdmUserId, sdaUserId, sdrUserId } = req.body || {}
  const sdrId = sdrUserId || sdaUserId
  if (!sdmUserId || !sdrId) {
    return res.status(400).json({ error: 'Both SDM and SDR are required.' })
  }

  const pair = await query(
    `SELECT id, name, title, sub_team FROM users
     WHERE id IN (:sdm, :sdr) AND team = 'SD' AND status = 'Active'`,
    { sdm: sdmUserId, sdr: sdrId }
  )
  const sdm = pair.find((u) => u.id === sdmUserId && u.title === 'SDM')
  const sdr = pair.find((u) => u.id === sdrId && (u.title === 'SDR' || u.title === 'SDA'))
  if (!sdm || !sdr) {
    return res.status(400).json({ error: 'Invalid SDM / SDR pair.' })
  }
  if (sdm.sub_team !== sdr.sub_team) {
    return res.status(400).json({ error: 'SDM and SDR must belong to the same SD pod (SD1–SD4).' })
  }

  await query(
    `UPDATE leads SET
       status = 'Assigned to SD',
       sdm_user_id = :sdmId, sdm_user_name = :sdmName,
       sda_user_id = :sdrId, sda_user_name = :sdrName,
       assigned_to_id = :sdmId, assigned_to_name = :sdmName,
       assigned_team = 'SD', assigned_by_id = :byId, assigned_by_name = :byName,
       updated_at = NOW()
     WHERE id = :id`,
    {
      id: req.params.id,
      sdmId: sdm.id,
      sdmName: sdm.name,
      sdrId: sdr.id,
      sdrName: sdr.name,
      byId: req.user.id,
      byName: req.user.name,
    }
  )
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Lead', :recordId, :label, 'assigned', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      recordId: req.params.id,
      label: req.params.id,
      detail: `Assigned to SD pod ${sdm.sub_team}: SDM ${sdm.name} + SDR ${sdr.name}`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )
  const rows = await query('SELECT * FROM leads WHERE id = :id', { id: req.params.id })
  res.json({ lead: rows[0] })
})
