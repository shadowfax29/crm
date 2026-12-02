import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'

export const listLiveAccounts = asyncHandler(async (req, res) => {
  if (!can(req.user, 'liveAccounts', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { q, status, accountId } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (q) {
    where += ' AND (account_name LIKE :q OR id LIKE :q)'
    params.q = `%${q}%`
  }
  if (status) {
    where += ' AND status = :status'
    params.status = status
  }
  if (accountId) {
    where += ' AND account_id = :accountId'
    params.accountId = accountId
  }

  const countRows = await query(`SELECT COUNT(*) AS total FROM live_accounts ${where}`, params)
  const total = countRows[0]?.total || 0

  const rows = await query(
    `SELECT * FROM live_accounts ${where} ORDER BY updated_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  res.json({ data: rows, ...paginationMeta(total, page, pageSize) })
})

export const getLiveAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'liveAccounts', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM live_accounts WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Live account not found' })
  const liveAccount = rows[0]

  const insertionOrders = await query('SELECT * FROM insertion_orders WHERE account_id = :id ORDER BY created_at DESC', { id: liveAccount.account_id })
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'LiveAccount' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id }
  )
  res.json({ liveAccount, insertionOrders, activities })
})

export const createLiveAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'liveAccounts', 'create') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  if (!b.accountId) return res.status(400).json({ error: 'Account is required.' })

  const accountRows = await query('SELECT id, account_name FROM accounts WHERE id = :id LIMIT 1', { id: b.accountId })
  if (!accountRows.length) return res.status(404).json({ error: 'Account not found.' })
  const account = accountRows[0]

  const id = newId('TM-ACC')
  await query(
    `INSERT INTO live_accounts (
      id, account_id, deal_id, account_name, status, live_date, account_manager, current_mrr,
      renewal_date, onboarding_stage, notes,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :accountId, :dealId, :accountName, :status, :liveDate, :accountManager, :currentMrr,
      :renewalDate, :onboardingStage, :notes,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id,
      accountId: account.id,
      dealId: b.dealId || null,
      accountName: b.accountName || account.account_name,
      status: b.status || 'Active',
      liveDate: b.liveDate ? new Date(b.liveDate) : new Date(),
      accountManager: b.accountManager || null,
      currentMrr: b.currentMrr || null,
      renewalDate: b.renewalDate ? new Date(b.renewalDate) : null,
      onboardingStage: b.onboardingStage || null,
      notes: b.notes || null,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  await logActivity({
    module: 'LiveAccount', recordId: id, recordLabel: b.accountName || account.account_name,
    action: 'created', detail: `${req.user.name} created live account "${b.accountName || account.account_name}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM live_accounts WHERE id = :id', { id })
  res.status(201).json({ liveAccount: rows[0] })
})

export const updateLiveAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'liveAccounts', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM live_accounts WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Live account not found' })
  const current = existing[0]
  const b = req.body || {}

  await query(
    `UPDATE live_accounts SET
      account_name = :accountName, deal_id = :dealId, status = :status, live_date = :liveDate,
      account_manager = :accountManager, current_mrr = :currentMrr,
      renewal_date = :renewalDate, onboarding_stage = :onboardingStage, notes = :notes,
      updated_at = NOW()
     WHERE id = :id`,
    {
      id,
      accountName: b.accountName ?? current.account_name,
      dealId: b.dealId !== undefined ? (b.dealId || null) : current.deal_id,
      status: b.status ?? current.status,
      liveDate: b.liveDate ? new Date(b.liveDate) : current.live_date,
      accountManager: b.accountManager ?? current.account_manager,
      currentMrr: b.currentMrr ?? current.current_mrr,
      renewalDate: b.renewalDate !== undefined ? (b.renewalDate ? new Date(b.renewalDate) : null) : current.renewal_date,
      onboardingStage: b.onboardingStage ?? current.onboarding_stage,
      notes: b.notes ?? current.notes,
    }
  )

  await logActivity({
    module: 'LiveAccount', recordId: id, recordLabel: b.accountName ?? current.account_name,
    action: 'updated', detail: `${req.user.name} updated live account "${b.accountName ?? current.account_name}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM live_accounts WHERE id = :id', { id })
  res.json({ liveAccount: rows[0] })
})

export const deleteLiveAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'liveAccounts', 'delete') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM live_accounts WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Live account not found' })
  const liveAccount = rows[0]

  await query('DELETE FROM live_accounts WHERE id = :id', { id })
  await logActivity({
    module: 'LiveAccount', recordId: id, recordLabel: liveAccount.account_name,
    action: 'deleted', detail: `${req.user.name} deleted live account "${liveAccount.account_name}"`, user: req.user,
  })
  res.json({ ok: true, message: `Live account "${liveAccount.account_name}" deleted.` })
})
