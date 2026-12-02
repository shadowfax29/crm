import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { logActivity } from '../utils/activityLog.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'

const dateOrNull = (v) => (v ? new Date(v) : null)

export const listInsertionOrders = asyncHandler(async (req, res) => {
  if (!can(req.user, 'insertionOrders', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { q, status, accountId, dealId } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (q) {
    where += ' AND (io.id LIKE :q OR a.account_name LIKE :q)'
    params.q = `%${q}%`
  }
  if (status) {
    where += ' AND io.status = :status'
    params.status = status
  }
  if (accountId) {
    where += ' AND io.account_id = :accountId'
    params.accountId = accountId
  }
  if (dealId) {
    where += ' AND io.deal_id = :dealId'
    params.dealId = dealId
  }

  const countRows = await query(
    `SELECT COUNT(*) AS total FROM insertion_orders io LEFT JOIN accounts a ON a.id = io.account_id ${where}`,
    params
  )
  const total = countRows[0]?.total || 0

  const rows = await query(
    `SELECT io.*, a.account_name FROM insertion_orders io LEFT JOIN accounts a ON a.id = io.account_id
     ${where} ORDER BY io.updated_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  res.json({ data: rows, ...paginationMeta(total, page, pageSize) })
})

export const getInsertionOrder = asyncHandler(async (req, res) => {
  if (!can(req.user, 'insertionOrders', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM insertion_orders WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Insertion order not found' })
  const io = rows[0]

  const accountRows = io.account_id ? await query('SELECT * FROM accounts WHERE id = :id LIMIT 1', { id: io.account_id }) : []
  const dealRows = io.deal_id ? await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id: io.deal_id }) : []
  const primaryContactRows = io.primary_contact_id ? await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: io.primary_contact_id }) : []
  const billingContactRows = io.billing_contact_id ? await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: io.billing_contact_id }) : []
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'InsertionOrder' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id }
  )
  res.json({
    insertionOrder: io,
    account: accountRows[0] || null,
    deal: dealRows[0] || null,
    primaryContact: primaryContactRows[0] || null,
    billingContact: billingContactRows[0] || null,
    activities,
  })
})

export const createInsertionOrder = asyncHandler(async (req, res) => {
  if (!can(req.user, 'insertionOrders', 'create') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  if (!b.accountId) return res.status(400).json({ error: 'Account is required.' })
  if (!b.dealId) return res.status(400).json({ error: 'Deal is required.' })

  const accountRows = await query('SELECT id FROM accounts WHERE id = :id LIMIT 1', { id: b.accountId })
  if (!accountRows.length) return res.status(404).json({ error: 'Account not found.' })
  const dealRows = await query('SELECT id FROM deals WHERE id = :id LIMIT 1', { id: b.dealId })
  if (!dealRows.length) return res.status(404).json({ error: 'Deal not found.' })

  const id = newId('TM-ION')
  const effectiveDate = b.status === 'IO Internal Sent' || b.status === 'IO External Sent'
    ? (b.effectiveDate ? dateOrNull(b.effectiveDate) : new Date())
    : dateOrNull(b.effectiveDate)

  await query(
    `INSERT INTO insertion_orders (
      id, deal_id, account_id, version, status, effective_date, primary_contact_id, billing_contact_id,
      offered_solution, inventory_type, product_ad_format, publisher_properties, deal_type,
      flight_start_date, flight_end_date, geography, payment_terms, payment_threshold, tax_id, generated_by,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :dealId, :accountId, :version, :status, :effectiveDate, :primaryContactId, :billingContactId,
      :offeredSolution, :inventoryType, :productAdFormat, :publisherProperties, :dealType,
      :flightStartDate, :flightEndDate, :geography, :paymentTerms, :paymentThreshold, :taxId, :generatedBy,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id,
      dealId: b.dealId,
      accountId: b.accountId,
      version: b.version || 'V1.0',
      status: b.status || 'IO Internal Sent',
      effectiveDate,
      primaryContactId: b.primaryContactId || null,
      billingContactId: b.billingContactId || null,
      offeredSolution: b.offeredSolution || null,
      inventoryType: b.inventoryType || null,
      productAdFormat: b.productAdFormat || null,
      publisherProperties: b.publisherProperties || null,
      dealType: b.dealType || null,
      flightStartDate: dateOrNull(b.flightStartDate),
      flightEndDate: dateOrNull(b.flightEndDate),
      geography: b.geography || null,
      paymentTerms: b.paymentTerms || null,
      paymentThreshold: b.paymentThreshold || null,
      taxId: b.taxId || null,
      generatedBy: b.generatedBy || req.user.name,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  await logActivity({
    module: 'InsertionOrder', recordId: id, recordLabel: id,
    action: 'created', detail: `${req.user.name} created insertion order "${id}"`, user: req.user,
  })

  const rows = await query('SELECT * FROM insertion_orders WHERE id = :id', { id })
  res.status(201).json({ insertionOrder: rows[0] })
})

export const updateInsertionOrder = asyncHandler(async (req, res) => {
  if (!can(req.user, 'insertionOrders', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query('SELECT * FROM insertion_orders WHERE id = :id LIMIT 1', { id })
  if (!existing.length) return res.status(404).json({ error: 'Insertion order not found' })
  const current = existing[0]
  const b = req.body || {}
  const nextStatus = b.status ?? current.status
  const statusChanged = nextStatus !== current.status
  const effectiveDate = statusChanged && !current.effective_date && (nextStatus === 'IO Internal Sent' || nextStatus === 'IO External Sent')
    ? new Date()
    : (b.effectiveDate !== undefined ? dateOrNull(b.effectiveDate) : current.effective_date)

  await query(
    `UPDATE insertion_orders SET
      version = :version, status = :status, effective_date = :effectiveDate,
      primary_contact_id = :primaryContactId, billing_contact_id = :billingContactId,
      offered_solution = :offeredSolution, inventory_type = :inventoryType,
      product_ad_format = :productAdFormat, publisher_properties = :publisherProperties, deal_type = :dealType,
      flight_start_date = :flightStartDate, flight_end_date = :flightEndDate, geography = :geography,
      payment_terms = :paymentTerms, payment_threshold = :paymentThreshold, tax_id = :taxId,
      generated_by = :generatedBy, updated_at = NOW()
     WHERE id = :id`,
    {
      id,
      version: b.version ?? current.version,
      status: nextStatus,
      effectiveDate,
      primaryContactId: b.primaryContactId !== undefined ? (b.primaryContactId || null) : current.primary_contact_id,
      billingContactId: b.billingContactId !== undefined ? (b.billingContactId || null) : current.billing_contact_id,
      offeredSolution: b.offeredSolution ?? current.offered_solution,
      inventoryType: b.inventoryType ?? current.inventory_type,
      productAdFormat: b.productAdFormat ?? current.product_ad_format,
      publisherProperties: b.publisherProperties ?? current.publisher_properties,
      dealType: b.dealType ?? current.deal_type,
      flightStartDate: b.flightStartDate !== undefined ? dateOrNull(b.flightStartDate) : current.flight_start_date,
      flightEndDate: b.flightEndDate !== undefined ? dateOrNull(b.flightEndDate) : current.flight_end_date,
      geography: b.geography ?? current.geography,
      paymentTerms: b.paymentTerms ?? current.payment_terms,
      paymentThreshold: b.paymentThreshold ?? current.payment_threshold,
      taxId: b.taxId ?? current.tax_id,
      generatedBy: b.generatedBy ?? current.generated_by,
    }
  )

  await logActivity({
    module: 'InsertionOrder', recordId: id, recordLabel: id,
    action: statusChanged ? 'status_changed' : 'updated',
    detail: statusChanged
      ? `${req.user.name} changed insertion order "${id}" status from ${current.status} to ${nextStatus}`
      : `${req.user.name} updated insertion order "${id}"`,
    user: req.user,
  })

  const rows = await query('SELECT * FROM insertion_orders WHERE id = :id', { id })
  res.json({ insertionOrder: rows[0] })
})

export const deleteInsertionOrder = asyncHandler(async (req, res) => {
  if (!can(req.user, 'insertionOrders', 'delete') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query('SELECT * FROM insertion_orders WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Insertion order not found' })

  await query('DELETE FROM insertion_orders WHERE id = :id', { id })
  await logActivity({
    module: 'InsertionOrder', recordId: id, recordLabel: id,
    action: 'deleted', detail: `${req.user.name} deleted insertion order "${id}"`, user: req.user,
  })
  res.json({ ok: true, message: `Insertion order "${id}" deleted.` })
})
