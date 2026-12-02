import XLSX from 'xlsx'
import { query } from '../config/db.js'
import { newId } from '../utils/id.js'

// The POC delivery Excel (see pocDeliveryService.js) already lists each
// company by "Seller Name/Company Name" — this template reuses that same
// column name so the POC team can add contact columns straight onto the file
// they were emailed and re-upload it here, matched back to the company by
// name (companies.seller_name is UNIQUE, so this match is unambiguous).
const HEADER_MAP = {
  'company name': 'company_name',
  'seller name': 'company_name',
  'seller name/company name': 'company_name',
  'first name': 'first_name',
  name: 'first_name',
  'last name': 'last_name',
  designation: 'designation',
  email: 'email',
  'linkedin id': 'linkedin_id',
  linkedin: 'linkedin_id',
  'contact no': 'contact_no',
  phone: 'contact_no',
  'poc country': 'poc_country',
  'country code': 'country_code',
  'social link': 'social_link',
  'contact category': 'contact_category',
  category: 'contact_category',
  seniority: 'seniority',
  department: 'department',
  status: 'status',
}

export const CONTACT_TEMPLATE_HEADERS = [
  'Company Name',
  'First Name',
  'Last Name',
  'Designation',
  'Email',
  'LinkedIn ID',
  'Contact No',
  'POC Country',
  'Country Code',
  'Contact Category',
  'Seniority',
  'Department',
  'Status',
  'Social Link',
]

function cellStr(v) {
  if (v == null || v === '') return null
  if (v instanceof Date) return v.toISOString()
  return String(v).trim()
}

export function parseContactWorkbook(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true })
  if (!rows.length) return { records: [], errors: [{ row: 0, message: 'Empty sheet' }] }

  let headerRowIdx = 0
  for (let i = 0; i < Math.min(5, rows.length); i += 1) {
    const joined = (rows[i] || []).map((c) => String(c || '')).join('|').toLowerCase()
    if (joined.includes('company name') || joined.includes('seller name')) {
      headerRowIdx = i
      break
    }
  }

  const headers = (rows[headerRowIdx] || []).map((h) => (h == null ? '' : String(h).trim()))
  const records = []
  const errors = []

  for (let r = headerRowIdx + 1; r < rows.length; r += 1) {
    const row = rows[r] || []
    if (!row.some((c) => c != null && String(c).trim() !== '')) continue

    const mapped = {}
    headers.forEach((h, colIdx) => {
      const key = HEADER_MAP[String(h || '').trim().toLowerCase()]
      if (!key) return
      mapped[key] = cellStr(row[colIdx])
    })

    if (!mapped.company_name) {
      errors.push({ row: r + 1, message: 'Company Name is required' })
      continue
    }
    records.push({ excelRow: r + 1, ...mapped })
  }

  return { records, errors }
}

const naOrValue = (v, field) => {
  const s = String(v ?? '').trim()
  if (!s) throw new Error(`${field} is required (value or NA)`)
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

/** Bulk-adds contacts against existing companies, matched by Company Name —
 * the Company module's "attach contacts the POC team sourced back onto the
 * matching company" flow. Every row is a new contact; this never edits an
 * existing one (same append-only spirit as the Master Data upload). */
export async function insertContactsBulk(records, user) {
  let success = 0
  const errors = []

  for (const rec of records) {
    try {
      const companyRows = await query(
        `SELECT id, seller_name, lead_id FROM companies WHERE LOWER(seller_name) = LOWER(:name) LIMIT 1`,
        { name: rec.company_name }
      )
      if (!companyRows.length) {
        errors.push({ row: rec.excelRow, message: `Company "${rec.company_name}" not found` })
        continue
      }
      const company = companyRows[0]

      const firstName = (rec.first_name || '').trim()
      if (!firstName) throw new Error('First Name is required')
      const designation = (rec.designation || '').trim()
      if (!designation) throw new Error('Designation is required')
      const contactCategory = (rec.contact_category || '').trim()
      if (!['Qualified', 'Generic'].includes(contactCategory)) {
        throw new Error('Contact Category must be Qualified or Generic')
      }

      const id = newId('TM-CON')
      await query(
        `INSERT INTO contacts (
          id, company_id, lead_id, first_name, last_name, designation, email, linkedin_id,
          contact_no, poc_country, country_code, social_link, contact_category, seniority, department, status,
          created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
        ) VALUES (
          :id, :companyId, :leadId, :firstName, :lastName, :designation, :email, :linkedinId,
          :contactNo, :pocCountry, :countryCode, :socialLink, :contactCategory, :seniority, :department, :status,
          :uid, :uname, :uid, :uname, :team
        )`,
        {
          id,
          companyId: company.id,
          leadId: company.lead_id || null,
          firstName,
          lastName: (rec.last_name || '').trim() || null,
          designation,
          email: naOrValue(rec.email, 'Email'),
          linkedinId: naOrValue(rec.linkedin_id, 'LinkedIn ID'),
          contactNo: naOrValue(rec.contact_no, 'Contact No'),
          pocCountry: naOrValue(rec.poc_country, 'POC Country'),
          countryCode: naOrValue(rec.country_code, 'Country Code'),
          socialLink: (rec.social_link || '').trim() || null,
          contactCategory,
          seniority: rec.seniority || null,
          department: rec.department || null,
          status: rec.status || 'Active',
          uid: user.id,
          uname: user.name,
          team: user.team,
        }
      )

      const label = `${firstName}${rec.last_name ? ` ${rec.last_name.trim()}` : ''}`
      await logActivity({
        module: 'Contact',
        recordId: id,
        recordLabel: label,
        action: 'created',
        detail: `${user.name} bulk-uploaded contact "${label}" (${contactCategory}) on ${company.seller_name}`,
        user,
      })
      await logActivity({
        module: 'Company',
        recordId: company.id,
        recordLabel: company.seller_name,
        action: 'updated',
        detail: `${user.name} added contact "${label}" (${contactCategory}) via bulk upload`,
        user,
      })

      success += 1
    } catch (err) {
      errors.push({ row: rec.excelRow, message: err.message })
    }
  }

  return { success, failed: errors.length, errors }
}
