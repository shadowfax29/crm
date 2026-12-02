import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'

export const DEAL_STAGES = ['Lead - Assigned', 'In-discussion', 'Won', 'Gone Cold', 'Lost', 'Reassigned']

export const listDeals = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { q, stage, dealType, accountId } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (q) {
    where += ' AND (deal_name LIKE :q OR account_name LIKE :q OR id LIKE :q)'
    params.q = `%${q}%`
  }
  if (stage) {
    where += ' AND stage = :stage'
    params.stage = stage
  }
  if (dealType) {
    where += ' AND deal_type = :dealType'
    params.dealType = dealType
  }
  if (accountId) {
    where += ' AND account_id = :accountId'
    params.accountId = accountId
  }

  const countRows = await query(`SELECT COUNT(*) AS total FROM deals ${where}`, params)
  const total = countRows[0]?.total || 0

  const rows = await query(
    `SELECT * FROM deals ${where} ORDER BY updated_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  const facets = {
    dealTypes: (await query(
      `SELECT DISTINCT deal_type AS v FROM deals WHERE deal_type IS NOT NULL AND deal_type <> '' ORDER BY v`
    )).map((r) => r.v),
  }

  res.json({ data: rows, facets, ...paginationMeta(total, page, pageSize) })
})

export const getDeal = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Deal not found' })
  const deal = rows[0]

  const primaryContactRows = deal.primary_contact_id
    ? await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: deal.primary_contact_id })
    : []
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'Deal' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id }
  )
  res.json({ deal, primaryContact: primaryContactRows[0] || null, activities })
})

export const createDeal = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'create') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  const dealName = String(b.dealName || '').trim()
  if (!dealName) return res.status(400).json({ error: 'Deal name is required.' })
  if (!b.accountId) return res.status(400).json({ error: 'Account is required.' })

  const accountRows = await query('SELECT id, account_name, lead_id, company_id FROM accounts WHERE id = :id LIMIT 1', { id: b.accountId })
  if (!accountRows.length) return res.status(404).json({ error: 'Account not found.' })
  const account = accountRows[0]

  const id = newId('TM-DLS')
  await query(
    `INSERT INTO deals (
      id, account_id, lead_id, company_id, account_name, deal_name, primary_contact_id,
      deal_owner_id, deal_owner_name, stage, deal_type, tapmind_solution, current_mrr, notes,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :accountId, :leadId, :companyId, :accountName, :dealName, :primaryContactId,
      :uid, :dealOwnerName, :stage, :dealType, :tapmindSolution, :currentMrr, :notes,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id,
      accountId: account.id,
      leadId: account.lead_id || null,
      companyId: account.company_id || null,
      accountName: account.account_name,
      dealName,
      primaryContactId: b.primaryContactId || null,
      dealOwnerName: b.dealOwnerName || req.user.name,
      stage: DEAL_STAGES.includes(b.stage) ? b.stage : 'Lead - Assigned',
      dealType: b.dealType || null,
      tapmindSolution: b.tapmindSolution || null,
      currentMrr: b.currentMrr || null,
      notes: b.notes || null,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  await logActivity({
    module: 'Deal', recordId: id, recordLabel: dealName,
    action: 'created', detail: `${req.user.name} created deal "${dealName}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM deals WHERE id = :id', { id })
  res.status(201).json({ deal: rows[0] })
})

export const updateDeal = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Deal not found' })
  const current = existing[0]
  const b = req.body || {}
  const dealName = String(b.dealName || '').trim()
  if (!dealName) return res.status(400).json({ error: 'Deal name is required.' })
  const stage = DEAL_STAGES.includes(b.stage) ? b.stage : current.stage
  const stageChanged = stage !== current.stage

  await query(
    `UPDATE deals SET
      deal_name = :dealName, primary_contact_id = :primaryContactId, deal_owner_name = :dealOwnerName,
      stage = :stage, deal_type = :dealType, tapmind_solution = :tapmindSolution, current_mrr = :currentMrr,
      notes = :notes, updated_at = NOW()
     WHERE id = :id`,
    {
      id,
      dealName,
      primaryContactId: b.primaryContactId ?? current.primary_contact_id,
      dealOwnerName: b.dealOwnerName ?? current.deal_owner_name,
      stage,
      dealType: b.dealType ?? current.deal_type,
      tapmindSolution: b.tapmindSolution ?? current.tapmind_solution,
      currentMrr: b.currentMrr ?? current.current_mrr,
      notes: b.notes ?? current.notes,
    }
  )

  await logActivity({
    module: 'Deal', recordId: id, recordLabel: dealName,
    action: stageChanged ? 'status_changed' : 'updated',
    detail: stageChanged
      ? `${req.user.name} changed deal "${dealName}" stage from ${current.stage} to ${stage}`
      : `${req.user.name} updated deal "${dealName}"`,
    user: req.user,
  })

  // Business rule: a Deal reaching "Won" transitions into a Live Account —
  // create one if it doesn't already exist for this deal. Safe to call
  // repeatedly since it's keyed on deal_id.
  if (stageChanged && stage === 'Won') {
    const existingLive = await query('SELECT id FROM live_accounts WHERE deal_id = :id LIMIT 1', { id })
    if (!existingLive.length) {
      const liveId = newId('TM-ACC')
      const renewalDate = new Date()
      renewalDate.setMonth(renewalDate.getMonth() + 12)
      await query(
        `INSERT INTO live_accounts (
          id, account_id, deal_id, account_name, status, live_date, account_manager, current_mrr,
          renewal_date, onboarding_stage, notes, created_by_id, created_by_name
        ) VALUES (
          :id, :accountId, :dealId, :accountName, 'Active', NOW(), :accountManager, :currentMrr,
          :renewalDate, 'Kickoff', :notes, :uid, :uname
        )`,
        {
          id: liveId,
          accountId: current.account_id,
          dealId: id,
          accountName: current.account_name,
          accountManager: current.deal_owner_name || req.user.name,
          currentMrr: current.current_mrr || null,
          renewalDate,
          notes: `Auto-created when "${dealName}" moved to Won.`,
          uid: req.user.id,
          uname: req.user.name,
        }
      )
      await logActivity({
        module: 'LiveAccount', recordId: liveId, recordLabel: current.account_name,
        action: 'created', detail: `Auto-created from deal "${dealName}" reaching Won`, user: req.user,
      })
    }
  }

  const rows = await query('SELECT * FROM deals WHERE id = :id', { id })
  res.json({ deal: rows[0] })
})

export const deleteDeal = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'delete') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Deal not found' })
  const deal = rows[0]

  await query('DELETE FROM deals WHERE id = :id', { id })
  await logActivity({
    module: 'Deal', recordId: id, recordLabel: deal.deal_name,
    action: 'deleted', detail: `${req.user.name} deleted deal "${deal.deal_name}"`, user: req.user,
  })
  res.json({ ok: true, message: `Deal "${deal.deal_name}" deleted.` })
})

export const assignDeal = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const { assigneeId } = req.body || {}
  if (!assigneeId) return res.status(400).json({ error: 'assigneeId is required.' })

  const rows = await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Deal not found' })
  const deal = rows[0]

  const userRows = await query('SELECT id, name, team FROM users WHERE id = :id AND status = "Active" LIMIT 1', { id: assigneeId })
  if (!userRows.length) return res.status(400).json({ error: 'Selected user not found.' })
  const assignee = userRows[0]

  await query(
    `UPDATE deals SET assigned_to_id = :uid, assigned_to_name = :uname, assigned_team = :team, updated_at = NOW() WHERE id = :id`,
    { id, uid: assignee.id, uname: assignee.name, team: assignee.team }
  )
  await logActivity({
    module: 'Deal', recordId: id, recordLabel: deal.deal_name,
    action: 'assigned', detail: `${req.user.name} assigned deal "${deal.deal_name}" to ${assignee.name}`, user: req.user,
  })

  const updated = await query('SELECT * FROM deals WHERE id = :id', { id })
  res.json({ deal: updated[0] })
})
