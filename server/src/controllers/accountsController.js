import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'

export const ACCOUNT_STATUSES = ['In Discussion', 'Gone cold', 'Live (Closed Won)', 'Lost']

export const listAccounts = asyncHandler(async (req, res) => {
  if (!can(req.user, 'accounts', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { q, status, accountType } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (q) {
    where += ' AND (account_name LIKE :q OR id LIKE :q OR legal_name LIKE :q)'
    params.q = `%${q}%`
  }
  if (status) {
    where += ' AND status = :status'
    params.status = status
  }
  if (accountType) {
    where += ' AND account_type = :accountType'
    params.accountType = accountType
  }

  const countRows = await query(`SELECT COUNT(*) AS total FROM accounts ${where}`, params)
  const total = countRows[0]?.total || 0

  const rows = await query(
    `SELECT * FROM accounts ${where} ORDER BY updated_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  const facets = {
    accountTypes: (await query(
      `SELECT DISTINCT account_type AS v FROM accounts WHERE account_type IS NOT NULL AND account_type <> '' ORDER BY v`
    )).map((r) => r.v),
  }

  res.json({ data: rows, facets, ...paginationMeta(total, page, pageSize) })
})

export const getAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'accounts', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM accounts WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Account not found' })
  const account = rows[0]

  const contacts = await query(
    `SELECT * FROM contacts WHERE account_id = :id OR (company_id IS NOT NULL AND company_id = :companyId)
     ORDER BY created_at DESC`,
    { id, companyId: account.company_id || '' }
  )
  const primaryContactRows = account.primary_contact_id
    ? await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: account.primary_contact_id })
    : []
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'Account' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id }
  )
  res.json({ account, contacts, primaryContact: primaryContactRows[0] || null, activities })
})

export const createAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'accounts', 'create') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  const accountName = String(b.accountName || '').trim()
  if (!accountName) return res.status(400).json({ error: 'Account name is required.' })

  const id = newId('TM-ACC')
  await query(
    `INSERT INTO accounts (
      id, account_name, legal_name, account_type, status, country, website,
      primary_contact_id, account_owner, source, notes,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :accountName, :legalName, :accountType, :status, :country, :website,
      :primaryContactId, :accountOwner, :source, :notes,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id,
      accountName,
      legalName: b.legalName || null,
      accountType: b.accountType || null,
      status: ACCOUNT_STATUSES.includes(b.status) ? b.status : 'In Discussion',
      country: b.country || null,
      website: b.website || null,
      primaryContactId: b.primaryContactId || null,
      accountOwner: b.accountOwner || req.user.name,
      source: b.source || 'direct',
      notes: b.notes || null,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  await logActivity({
    module: 'Account', recordId: id, recordLabel: accountName,
    action: 'created', detail: `${req.user.name} created account "${accountName}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM accounts WHERE id = :id', { id })
  res.status(201).json({ account: rows[0] })
})

export const updateAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'accounts', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM accounts WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Account not found' })
  const current = existing[0]
  const b = req.body || {}
  const accountName = String(b.accountName || '').trim()
  if (!accountName) return res.status(400).json({ error: 'Account name is required.' })
  const status = ACCOUNT_STATUSES.includes(b.status) ? b.status : current.status

  await query(
    `UPDATE accounts SET
      account_name = :accountName, legal_name = :legalName, account_type = :accountType,
      status = :status, lost_reason = :lostReason, country = :country, website = :website,
      primary_contact_id = :primaryContactId, account_owner = :accountOwner, source = :source,
      notes = :notes, updated_at = NOW()
     WHERE id = :id`,
    {
      id,
      accountName,
      legalName: b.legalName ?? current.legal_name,
      accountType: b.accountType ?? current.account_type,
      status,
      lostReason: status === 'Lost' ? (b.lostReason ?? current.lost_reason) : null,
      country: b.country ?? current.country,
      website: b.website ?? current.website,
      primaryContactId: b.primaryContactId ?? current.primary_contact_id,
      accountOwner: b.accountOwner ?? current.account_owner,
      source: b.source ?? current.source,
      notes: b.notes ?? current.notes,
    }
  )

  await logActivity({
    module: 'Account', recordId: id, recordLabel: accountName,
    action: 'updated', detail: `${req.user.name} updated account "${accountName}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM accounts WHERE id = :id', { id })
  res.json({ account: rows[0] })
})

export const deleteAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'accounts', 'delete') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM accounts WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Account not found' })
  const account = rows[0]

  await query('DELETE FROM accounts WHERE id = :id', { id })
  await logActivity({
    module: 'Account', recordId: id, recordLabel: account.account_name,
    action: 'deleted', detail: `${req.user.name} deleted account "${account.account_name}"`, user: req.user,
  })
  res.json({ ok: true, message: `Account "${account.account_name}" deleted.` })
})

export const assignAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'accounts', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const { assigneeId, alsoRelated } = req.body || {}
  if (!assigneeId) return res.status(400).json({ error: 'assigneeId is required.' })

  const rows = await query('SELECT * FROM accounts WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Account not found' })
  const account = rows[0]

  const userRows = await query('SELECT id, name, team FROM users WHERE id = :id AND status = "Active" LIMIT 1', { id: assigneeId })
  if (!userRows.length) return res.status(400).json({ error: 'Selected user not found.' })
  const assignee = userRows[0]

  await query(
    `UPDATE accounts SET assigned_to_id = :uid, assigned_to_name = :uname, assigned_team = :team, updated_at = NOW() WHERE id = :id`,
    { id, uid: assignee.id, uname: assignee.name, team: assignee.team }
  )
  await logActivity({
    module: 'Account', recordId: id, recordLabel: account.account_name,
    action: 'assigned', detail: `${req.user.name} assigned account "${account.account_name}" to ${assignee.name}`, user: req.user,
  })

  if (alsoRelated) {
    await query(
      `UPDATE contacts SET assigned_to_id = :uid, assigned_to_name = :uname, assigned_team = :team
       WHERE account_id = :id OR (company_id IS NOT NULL AND company_id = :companyId)`,
      { id, companyId: account.company_id || '', uid: assignee.id, uname: assignee.name, team: assignee.team }
    )
  }

  const updated = await query('SELECT * FROM accounts WHERE id = :id', { id })
  res.json({ account: updated[0] })
})
