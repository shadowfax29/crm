import multer from 'multer'
import XLSX from 'xlsx'
import { query } from '../config/db.js'
import { cached } from '../utils/cache.js'
import { cachedCount } from '../utils/cachedCount.js'
import { searchCondition } from '../utils/search.js'
import { ensureSchemaFeatures } from '../utils/schemaFeatures.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { parsePagination, paginationMeta, pageMeta } from '../utils/pagination.js'
import { parseContactWorkbook, insertContactsBulk, CONTACT_TEMPLATE_HEADERS } from '../services/contactBulkUploadService.js'
import { buildErrorCsv } from '../utils/errorReport.js'

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } })
export const contactUploadMiddleware = upload.single('file')

/** Downloadable .xlsx with just the current bulk-upload header row, so the
 * template can never drift out of sync with what the parser actually expects. */
export const downloadContactTemplate = asyncHandler(async (req, res) => {
  if (!req.user.isRoot && req.user.team !== 'POC') {
    return res.status(403).json({ error: 'Only POC team members and Root users can bulk upload contacts.' })
  }
  const ws = XLSX.utils.aoa_to_sheet([CONTACT_TEMPLATE_HEADERS])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Contacts')
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', 'attachment; filename="TapMind-Contacts-Template.xlsx"')
  res.send(buffer)
})

/** Bulk-add contacts sourced against companies already in the system —
 * matched by Company Name (see contactBulkUploadService.js), e.g. the POC
 * team adding contact columns onto the company list they were emailed and
 * re-uploading it here. */
export const bulkUploadContacts = asyncHandler(async (req, res) => {
  if (!req.user.isRoot && req.user.team !== 'POC') {
    return res.status(403).json({ error: 'Only POC team members and Root users can bulk upload contacts.' })
  }
  if (!req.file) return res.status(400).json({ error: 'Upload an Excel file (.xlsx).' })

  const { records, errors: parseErrors } = parseContactWorkbook(req.file.buffer)
  if (!records.length) {
    return res.status(400).json({
      error: 'No valid rows (Company Name required).',
      parseErrors,
      errorCsv: parseErrors.length ? buildErrorCsv(parseErrors) : undefined,
      errorFileName: parseErrors.length ? 'contacts-upload-errors.csv' : undefined,
    })
  }

  const result = await insertContactsBulk(records, req.user)
  const combinedErrors = [...parseErrors, ...result.errors]
  res.status(201).json({
    message: `Added ${result.success} contact(s). ${result.failed} row(s) failed.`
      + (combinedErrors.length ? ' Download the error file for details.' : ''),
    parseErrors,
    ...result,
    errorCsv: combinedErrors.length ? buildErrorCsv(combinedErrors) : undefined,
    errorFileName: combinedErrors.length ? 'contacts-upload-errors.csv' : undefined,
  })
})

const NA_OR_VALUE = (v, field) => {
  const s = String(v ?? '').trim()
  if (!s) throw Object.assign(new Error(`${field} is required (value or NA).`), { status: 400 })
  return s
}

async function logActivity({ module, recordId, recordLabel, action, detail, user }) {
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, :module, :rid, :label, :action, :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      module,
      rid: recordId,
      label: recordLabel,
      action,
      detail,
      actor: user.name,
      actorId: user.id,
    }
  )
}

export const listContacts = asyncHandler(async (req, res) => {
  if (!can(req.user, 'contacts', 'view')) return res.status(403).json({ error: 'Forbidden' })
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { companyId, accountId, forAccountId, q, category, country, inventoryType } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (companyId) {
    where += ' AND ct.company_id = :companyId'
    params.companyId = companyId
  }
  if (accountId) {
    where += ' AND ct.account_id = :accountId'
    params.accountId = accountId
  }
  if (forAccountId) {
    const accountRows = await query('SELECT company_id FROM accounts WHERE id = :id LIMIT 1', { id: forAccountId })
    const accCompanyId = accountRows[0]?.company_id || ''
    where += ' AND (ct.account_id = :forAccountId OR (ct.company_id IS NOT NULL AND ct.company_id = :accCompanyId))'
    params.forAccountId = forAccountId
    params.accCompanyId = accCompanyId
  }
  if (category) {
    where += ' AND ct.contact_category = :category'
    params.category = category
  }
  if (country) {
    where += ' AND (ct.poc_country = :country OR c.publisher_country = :country)'
    params.country = country
  }
  if (inventoryType) {
    where += ' AND c.inventory_type = :inventoryType'
    params.inventoryType = inventoryType
  }
  if (q) {
    await ensureSchemaFeatures()
    // Contact's own fields via its full-text index, plus contacts whose
    // company name matches (resolved once via the companies index).
    const contactSide = searchCondition({
      index: 'ft_contacts_search',
      matchCols: 'ct.first_name, ct.last_name, ct.email, ct.contact_no, ct.designation, ct.linkedin_id',
      likeCols: ['ct.first_name', 'ct.last_name', 'ct.email', 'ct.contact_no', 'ct.designation', 'ct.linkedin_id'],
      q, params, key: 'q',
    })
    const companySide = searchCondition({
      index: 'ft_companies_search', matchCols: 'c2.seller_name, c2.id, c2.category',
      likeCols: ['c2.seller_name'], q, params, key: 'qc',
    })
    where += ` AND (${contactSide} OR ct.company_id IN (SELECT c2.id FROM companies c2 WHERE ${companySide}))`
  }

  const total = await cachedCount('contacts', `SELECT COUNT(*) AS total FROM contacts ct LEFT JOIN companies c ON c.id = ct.company_id ${where}`, params)

  const rows = await query(
    `SELECT ct.*,
      c.seller_name AS company_name,
      c.inventory_type AS company_inventory,
      c.publisher_country AS company_country,
      c.channel AS company_channel,
      c.status AS company_status,
      c.tier AS company_tier
    FROM (
      SELECT ct.id FROM contacts ct LEFT JOIN companies c ON c.id = ct.company_id
      ${where} ORDER BY ct.updated_at DESC LIMIT ${pageSize} OFFSET ${offset}
    ) page
    JOIN contacts ct ON ct.id = page.id
    LEFT JOIN companies c ON c.id = ct.company_id
    ORDER BY ct.updated_at DESC`,
    params
  )

  const facets = await cached('facets:contacts', 10 * 60 * 1000, async () => ({
    categories: ['Qualified', 'Generic'],
    countries: (await query(
      `SELECT DISTINCT poc_country AS v FROM contacts WHERE poc_country IS NOT NULL AND poc_country <> '' AND poc_country <> 'NA' ORDER BY v`
    )).map((r) => r.v),
    inventoryTypes: (await query(
      `SELECT DISTINCT c.inventory_type AS v FROM contacts ct
       JOIN companies c ON c.id = ct.company_id
       WHERE c.inventory_type IS NOT NULL AND c.inventory_type <> '' ORDER BY v`
    )).map((r) => r.v),
  }))

  res.json({ data: rows, facets, ...pageMeta(total, page, pageSize, offset, rows.length) })
})

export const createContact = asyncHandler(async (req, res) => {
  if (!can(req.user, 'contacts', 'create')) return res.status(403).json({ error: 'Forbidden' })
  const b = req.body || {}
  let companyId = b.companyId || req.params.companyId
  const accountId = b.accountId || null

  let company = companyId
    ? await query('SELECT id, seller_name, lead_id FROM companies WHERE id = :id LIMIT 1', { id: companyId })
    : []
  if (companyId && !company.length) return res.status(404).json({ error: 'Company not found.' })

  let account = null
  if (accountId) {
    const accountRows = await query('SELECT id, account_name, company_id FROM accounts WHERE id = :id LIMIT 1', { id: accountId })
    if (!accountRows.length) return res.status(404).json({ error: 'Account not found.' })
    account = accountRows[0]
    if (!companyId && account.company_id) {
      companyId = account.company_id
      company = await query('SELECT id, seller_name, lead_id FROM companies WHERE id = :id LIMIT 1', { id: companyId })
    }
  }
  if (!companyId && !accountId) return res.status(400).json({ error: 'companyId or accountId is required.' })

  if (!b.firstName?.trim()) return res.status(400).json({ error: 'Name is required.' })
  if (!b.designation?.trim()) return res.status(400).json({ error: 'Designation is required.' })
  if (!['Qualified', 'Generic'].includes(b.contactCategory)) {
    return res.status(400).json({ error: 'Contact Category must be Qualified or Generic.' })
  }

  const id = newId('TM-CON')
  const firstName = b.firstName.trim()
  await query(
    `INSERT INTO contacts (
      id, company_id, account_id, lead_id, first_name, last_name, designation, email, linkedin_id,
      contact_no, poc_country, country_code, social_link, contact_category, seniority, department, status,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :companyId, :accountId, :leadId, :firstName, :lastName, :designation, :email, :linkedinId,
      :contactNo, :pocCountry, :countryCode, :socialLink, :contactCategory, :seniority, :department, :status,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id,
      companyId: companyId || null,
      accountId,
      leadId: company[0]?.lead_id || null,
      firstName,
      lastName: (b.lastName || '').trim() || null,
      designation: b.designation.trim(),
      email: NA_OR_VALUE(b.email, 'Email'),
      linkedinId: NA_OR_VALUE(b.linkedinId, 'LinkedIn ID'),
      contactNo: NA_OR_VALUE(b.contactNo, 'Contact No'),
      pocCountry: NA_OR_VALUE(b.pocCountry, 'POC Country'),
      countryCode: NA_OR_VALUE(b.countryCode, 'Country Code'),
      socialLink: b.socialLink?.trim() || null,
      contactCategory: b.contactCategory,
      seniority: b.seniority || null,
      department: b.department || null,
      status: b.status || 'Active',
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  const label = `${firstName}${b.lastName ? ` ${b.lastName.trim()}` : ''}`
  const onLabel = company[0]?.seller_name || account?.account_name || ''
  await logActivity({
    module: 'Contact',
    recordId: id,
    recordLabel: label,
    action: 'created',
    detail: `${req.user.name} created contact "${label}" (${b.contactCategory})${onLabel ? ` on ${onLabel}` : ''}`,
    user: req.user,
  })
  if (company[0]) {
    await logActivity({
      module: 'Company',
      recordId: companyId,
      recordLabel: company[0].seller_name,
      action: 'updated',
      detail: `${req.user.name} added contact "${label}" (${b.contactCategory})`,
      user: req.user,
    })
  }
  if (account) {
    await logActivity({
      module: 'Account',
      recordId: account.id,
      recordLabel: account.account_name,
      action: 'updated',
      detail: `${req.user.name} added contact "${label}" (${b.contactCategory})`,
      user: req.user,
    })
  }

  const rows = await query('SELECT * FROM contacts WHERE id = :id', { id })
  res.status(201).json({ contact: rows[0] })
})

export const getContact = asyncHandler(async (req, res) => {
  if (!can(req.user, 'contacts', 'view')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const rows = await query(
    `SELECT ct.*, c.seller_name AS company_name, c.status AS company_status, c.publisher_country AS company_country
     FROM contacts ct LEFT JOIN companies c ON c.id = ct.company_id
     WHERE ct.id = :id LIMIT 1`,
    { id }
  )
  if (!rows.length) return res.status(404).json({ error: 'Contact not found.' })
  const contact = rows[0]
  const accountRows = contact.account_id
    ? await query('SELECT * FROM accounts WHERE id = :id LIMIT 1', { id: contact.account_id })
    : []
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'Contact' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id }
  )
  res.json({ contact, account: accountRows[0] || null, activities })
})

export const assignContact = asyncHandler(async (req, res) => {
  if (!can(req.user, 'contacts', 'edit')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const { assigneeId } = req.body || {}
  if (!assigneeId) return res.status(400).json({ error: 'assigneeId is required.' })

  const rows = await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Contact not found.' })
  const contact = rows[0]

  const userRows = await query('SELECT id, name, team FROM users WHERE id = :id AND status = "Active" LIMIT 1', { id: assigneeId })
  if (!userRows.length) return res.status(400).json({ error: 'Selected user not found.' })
  const assignee = userRows[0]

  await query(
    `UPDATE contacts SET assigned_to_id = :uid, assigned_to_name = :uname, assigned_team = :team WHERE id = :id`,
    { id, uid: assignee.id, uname: assignee.name, team: assignee.team }
  )

  const label = `${contact.first_name}${contact.last_name ? ` ${contact.last_name}` : ''}`
  await logActivity({
    module: 'Contact',
    recordId: id,
    recordLabel: label,
    action: 'assigned',
    detail: `${req.user.name} assigned contact "${label}" to ${assignee.name}`,
    user: req.user,
  })

  const updated = await query('SELECT * FROM contacts WHERE id = :id', { id })
  res.json({ contact: updated[0] })
})

export const updateContact = asyncHandler(async (req, res) => {
  if (!can(req.user, 'contacts', 'edit')) return res.status(403).json({ error: 'Forbidden' })
  const id = req.params.id
  const existing = await query(
    `SELECT ct.*, c.seller_name AS company_name
     FROM contacts ct LEFT JOIN companies c ON c.id = ct.company_id
     WHERE ct.id = :id LIMIT 1`,
    { id }
  )
  if (!existing.length) return res.status(404).json({ error: 'Contact not found.' })
  const prev = existing[0]
  const b = req.body || {}

  if (!b.firstName?.trim()) return res.status(400).json({ error: 'Name is required.' })
  if (!b.designation?.trim()) return res.status(400).json({ error: 'Designation is required.' })
  if (!['Qualified', 'Generic'].includes(b.contactCategory)) {
    return res.status(400).json({ error: 'Contact Category must be Qualified or Generic.' })
  }

  const firstName = b.firstName.trim()
  const lastName = (b.lastName || '').trim() || null
  await query(
    `UPDATE contacts SET
      first_name = :firstName,
      last_name = :lastName,
      designation = :designation,
      email = :email,
      linkedin_id = :linkedinId,
      contact_no = :contactNo,
      poc_country = :pocCountry,
      country_code = :countryCode,
      social_link = :socialLink,
      contact_category = :contactCategory,
      seniority = :seniority,
      department = :department,
      status = :status,
      updated_at = NOW()
     WHERE id = :id`,
    {
      id,
      firstName,
      lastName,
      designation: b.designation.trim(),
      email: NA_OR_VALUE(b.email, 'Email'),
      linkedinId: NA_OR_VALUE(b.linkedinId, 'LinkedIn ID'),
      contactNo: NA_OR_VALUE(b.contactNo, 'Contact No'),
      pocCountry: NA_OR_VALUE(b.pocCountry, 'POC Country'),
      countryCode: NA_OR_VALUE(b.countryCode, 'Country Code'),
      socialLink: b.socialLink?.trim() || null,
      contactCategory: b.contactCategory,
      seniority: b.seniority ?? prev.seniority,
      department: b.department ?? prev.department,
      status: b.status ?? prev.status,
    }
  )

  const label = `${firstName}${lastName ? ` ${lastName}` : ''}`
  await logActivity({
    module: 'Contact',
    recordId: id,
    recordLabel: label,
    action: 'updated',
    detail: `${req.user.name} updated contact "${label}"`,
    user: req.user,
  })
  if (prev.company_id) {
    await logActivity({
      module: 'Company',
      recordId: prev.company_id,
      recordLabel: prev.company_name || prev.company_id,
      action: 'updated',
      detail: `${req.user.name} edited contact "${label}"`,
      user: req.user,
    })
  }

  const rows = await query('SELECT * FROM contacts WHERE id = :id', { id })
  res.json({ contact: rows[0] })
})

/** Remove contact from company (delete contact record). */
export const deleteContact = asyncHandler(async (req, res) => {
  if (!req.user.isRoot) {
    return res.status(403).json({ error: 'Only Root users can delete contacts.' })
  }
  const id = req.params.id
  const existing = await query(
    `SELECT ct.*, c.seller_name AS company_name
     FROM contacts ct LEFT JOIN companies c ON c.id = ct.company_id
     WHERE ct.id = :id LIMIT 1`,
    { id }
  )
  if (!existing.length) return res.status(404).json({ error: 'Contact not found.' })
  const prev = existing[0]
  const label = `${prev.first_name}${prev.last_name ? ` ${prev.last_name}` : ''}`

  await query('DELETE FROM contacts WHERE id = :id', { id })

  await logActivity({
    module: 'Contact',
    recordId: id,
    recordLabel: label,
    action: 'deleted',
    detail: `${req.user.name} removed contact "${label}" from ${prev.company_name || 'company'}`,
    user: req.user,
  })
  if (prev.company_id) {
    await logActivity({
      module: 'Company',
      recordId: prev.company_id,
      recordLabel: prev.company_name || prev.company_id,
      action: 'updated',
      detail: `${req.user.name} removed contact "${label}" from company`,
      user: req.user,
    })
  }

  res.json({ ok: true, message: `Contact "${label}" removed.` })
})
