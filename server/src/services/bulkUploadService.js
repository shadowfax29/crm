import XLSX from 'xlsx'
import { query } from '../config/db.js'
import { newId } from '../utils/id.js'
import { diffPropertyFields, diffOnNewProperty, computeEnrichedSnapshot } from './companyEnrichment.js'

// Keys are matched case-insensitively (see headerKey() below) so header text
// variations (casing, "Adapter" vs "Adapters", etc.) across template revisions
// don't silently drop columns. Multiple keys may map to the same field to
// support renamed/synonymous headers across template versions.
const HEADER_MAP = {
  'date of lead provided': 'date_of_lead_provided',
  'lead assigned by': 'lead_assigned_by',
  'provided to': 'provided_to',
  'seller name': 'seller_name',
  'seller name/company name': 'seller_name',
  'company name': 'seller_name',
  'inventory type': 'inventory_type',
  'domain/bundleid': 'domain_bundle_id',
  'app name': 'app_name',
  'app/website name': 'app_name',
  'app website': 'app_website',
  'app/website': 'app_website',
  'ads.txt url': 'ads_txt_url',
  'developer company url': 'developer_company_url',
  'publisher country': 'publisher_country',
  dau: 'dau',
  mau: 'mau',
  'last 30 days downloads': 'last_30_days_downloads',
  mediation: 'mediation',
  sdk: 'sdk_adapters',
  adapter: 'sdk_adapters',
  adapters: 'sdk_adapters',
  'sdk adapter': 'sdk_adapters',
  'sdk adapters': 'sdk_adapters',
  'top 3 countries': 'top_3_countries',
  'in app purchase (yes/no)': 'in_app_purchase',
  'contains ads or not': 'contains_ads',
  category: 'category',
  'active status': 'active_status',
  installs: 'installs',
  tier: 'tier',
  rating: 'rating',
  reviews: 'reviews',
  'content rating': 'content_rating',
  'using gam or not': 'using_gam',
  'app type': 'app_type',
  'os type': 'app_type',
  'gam partner': 'gam_partner',
}

// Exact header row for the downloadable template — must stay in sync with
// HEADER_MAP above (every header here must resolve via headerKey()).
export const TEMPLATE_HEADERS = [
  'Seller Name/Company Name',
  'App/Website Name',
  'Domain/BundleID',
  'Inventory type',
  'OS Type',
  'App/Website',
  'ads.txt URL',
  'Developer Company URL',
  'Publisher Country',
  'DAU',
  'MAU',
  'Last 30 days Downloads',
  'Mediation',
  'SDK Adapters',
  'Top 3 Countries',
  'In App Purchase (Yes/No)',
  'Contains Ads or Not',
  'Category',
  'Active Status',
  'Installs',
  'Tier',
  'Rating',
  'Reviews',
  'Content Rating',
  'Using GAM or Not',
  'Gam partner',
]

function headerKey(h) {
  return HEADER_MAP[String(h || '').trim().toLowerCase()]
}

function excelDateToISO(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'number') {
    const d = XLSX.SSF.parse_date_code(value)
    if (!d) return null
    return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`
  }
  const s = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const parsed = new Date(s)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  return null
}

function cellStr(v) {
  if (v == null || v === '') return null
  if (v instanceof Date) return v.toISOString()
  return String(v).trim()
}

export function parseBaWorkbook(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true })
  if (!rows.length) return { records: [], errors: [{ row: 0, message: 'Empty sheet' }] }

  let headerRowIdx = 0
  for (let i = 0; i < Math.min(5, rows.length); i += 1) {
    const joined = (rows[i] || []).map((c) => String(c || '')).join('|').toLowerCase()
    if (joined.includes('seller name') || joined.includes('company name')) {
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
      const key = headerKey(h)
      if (!key) return
      let val = row[colIdx]
      if (key === 'date_of_lead_provided') val = excelDateToISO(val)
      else val = cellStr(val)
      mapped[key] = val
    })

    if (!mapped.seller_name) {
      errors.push({ row: r + 1, message: 'Seller Name is required' })
      continue
    }
    records.push({ excelRow: r + 1, ...mapped })
  }

  return { records, errors }
}

export async function upsertCompany(rec, user) {
  const existing = await query(
    `SELECT id FROM companies WHERE LOWER(seller_name) = LOWER(:seller) LIMIT 1`,
    { seller: rec.seller_name }
  )
  if (existing.length) {
    // Existing company is kept as-is (Master Data / seller snapshot is immutable)
    return { id: existing[0].id, created: false }
  }

  const id = newId('TM-SEL')
  await query(
    `INSERT INTO companies (
      id, seller_name, inventory_type, app_type, gam_partner, publisher_country, developer_company_url,
      app_website, tier, category, status, created_by_id, created_by_name
    ) VALUES (
      :id, :seller_name, :inventory_type, :app_type, :gam_partner, :publisher_country, :developer_company_url,
      :app_website, :tier, :category, 'Active', :uid, :uname
    )`,
    {
      id,
      seller_name: rec.seller_name,
      inventory_type: rec.inventory_type || null,
      app_type: rec.app_type || null,
      gam_partner: rec.gam_partner || null,
      publisher_country: rec.publisher_country || null,
      developer_company_url: rec.developer_company_url || null,
      app_website: rec.app_website || null,
      tier: rec.tier || null,
      category: rec.category || null,
      uid: user.id,
      uname: user.name,
    }
  )
  return { id, created: true }
}

/** Bulk upload A–AA → Master Data rows + unique Company per Seller Name */
export async function insertMasterData(records, user, fileName) {
  const batchId = newId('TM-MST')
  let success = 0
  let companiesCreated = 0
  const insertErrors = []
  const seenSellers = new Set()

  for (const rec of records) {
    const mdId = newId('TM-PRP')
    try {
      const company = await upsertCompany(rec, user)
      if (company.created && !seenSellers.has(rec.seller_name.toLowerCase())) {
        companiesCreated += 1
        seenSellers.add(rec.seller_name.toLowerCase())
      }

      // An App Bundle ID / domain already registered under a DIFFERENT
      // company can't be re-claimed by this one — same app, different
      // seller is a data-integrity problem (duplicate/rebranded listing),
      // not a legitimate new property. Same seller re-uploading their own
      // bundle is fine (that's just another property row for them).
      if (rec.domain_bundle_id) {
        const clash = await query(
          `SELECT m.company_id, c.seller_name FROM master_data m
           JOIN companies c ON c.id = m.company_id
           WHERE m.domain_bundle_id = :bundle AND m.company_id <> :companyId LIMIT 1`,
          { bundle: rec.domain_bundle_id, companyId: company.id }
        )
        if (clash.length) {
          throw new Error(
            `App Bundle ID/Domain "${rec.domain_bundle_id}" is already registered under "${clash[0].seller_name}" (${clash[0].company_id}).`
          )
        }
      }

      // Only an existing company (already has prior properties) has a
      // "before" state worth diffing — a brand-new company has nothing to
      // compare against yet.
      const before = company.created ? null : await computeEnrichedSnapshot(company.id)

      await query(
        `INSERT INTO master_data (
          id, company_id, date_of_lead_provided, lead_assigned_by, provided_to, seller_name,
          inventory_type, app_type, gam_partner, domain_bundle_id, app_name, app_website, ads_txt_url,
          developer_company_url, publisher_country, dau, mau, last_30_days_downloads,
          mediation, sdk_adapters, top_3_countries, in_app_purchase, contains_ads,
          category, active_status, installs, tier, rating, reviews, content_rating, using_gam,
          upload_batch_id, created_by_id, created_by_name
        ) VALUES (
          :id, :company_id, :date_of_lead_provided, :lead_assigned_by, :provided_to, :seller_name,
          :inventory_type, :app_type, :gam_partner, :domain_bundle_id, :app_name, :app_website, :ads_txt_url,
          :developer_company_url, :publisher_country, :dau, :mau, :last_30_days_downloads,
          :mediation, :sdk_adapters, :top_3_countries, :in_app_purchase, :contains_ads,
          :category, :active_status, :installs, :tier, :rating, :reviews, :content_rating, :using_gam,
          :upload_batch_id, :created_by_id, :created_by_name
        )`,
        {
          id: mdId,
          company_id: company.id,
          date_of_lead_provided: rec.date_of_lead_provided || null,
          lead_assigned_by: rec.lead_assigned_by || user.name,
          provided_to: rec.provided_to || null,
          seller_name: rec.seller_name,
          inventory_type: rec.inventory_type || null,
          app_type: rec.app_type || null,
          gam_partner: rec.gam_partner || null,
          domain_bundle_id: rec.domain_bundle_id || null,
          app_name: rec.app_name || null,
          app_website: rec.app_website || null,
          ads_txt_url: rec.ads_txt_url || null,
          developer_company_url: rec.developer_company_url || null,
          publisher_country: rec.publisher_country || null,
          dau: rec.dau || null,
          mau: rec.mau || null,
          last_30_days_downloads: rec.last_30_days_downloads || null,
          mediation: rec.mediation || null,
          sdk_adapters: rec.sdk_adapters || null,
          top_3_countries: rec.top_3_countries || null,
          in_app_purchase: rec.in_app_purchase || null,
          contains_ads: rec.contains_ads || null,
          category: rec.category || null,
          active_status: rec.active_status || null,
          installs: rec.installs || null,
          tier: rec.tier || null,
          rating: rec.rating || null,
          reviews: rec.reviews || null,
          content_rating: rec.content_rating || null,
          using_gam: rec.using_gam || null,
          upload_batch_id: batchId,
          created_by_id: user.id,
          created_by_name: user.name,
        }
      )

      await query(
        `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
         VALUES (:id, 'MasterData', :recordId, :label, 'created', :detail, :actor, :actorId)`,
        {
          id: newId('ACT'),
          recordId: mdId,
          label: rec.seller_name,
          detail: `Master Data row uploaded → Company ${company.id}`,
          actor: user.name,
          actorId: user.id,
        }
      )

      // Log a readable change line per enriched field that grew because of
      // this new property (e.g. "DAU increased from 5k to 10k", "Mediation
      // Platform: added Unity") — nothing to diff on a brand-new company
      // since `before` is null in that case. Tagged to the new property's
      // own id (module 'CompanyProperty') so it nests inside that property's
      // card on the Company Detail page, not a separate company-wide list.
      if (before) {
        const after = await computeEnrichedSnapshot(company.id)
        const changes = diffOnNewProperty(before, after)
        for (const message of changes) {
          await query(
            `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
             VALUES (:id, 'CompanyProperty', :recordId, :label, 'updated', :detail, :actor, :actorId)`,
            {
              id: newId('ACT'),
              recordId: mdId,
              label: rec.app_name || rec.seller_name,
              detail: message,
              actor: user.name,
              actorId: user.id,
            }
          )
        }
      }

      success += 1
    } catch (err) {
      insertErrors.push({ row: rec.excelRow, message: err.message })
    }
  }

  await query(
    `INSERT INTO upload_batches
      (id, uploaded_by_id, uploaded_by_name, file_name, total_rows, success_rows, failed_rows, errors_json)
     VALUES
      (:id, :uid, :uname, :fileName, :total, :success, :failed, :errors)`,
    {
      id: batchId,
      uid: user.id,
      uname: user.name,
      fileName: fileName || null,
      total: records.length,
      success,
      failed: insertErrors.length,
      errors: JSON.stringify(insertErrors),
    }
  )

  return {
    batchId,
    success,
    failed: insertErrors.length,
    companiesCreated,
    errors: insertErrors,
  }
}

// Header map for the standalone "Add Company" bulk-*create* flow — company-
// level fields only (no per-app/property fields like Domain/BundleID, DAU,
// etc. — those belong to a Master Data upload, not a bare company record).
const COMPANY_CREATE_HEADER_MAP = {
  'seller name': 'seller_name',
  'seller name/company name': 'seller_name',
  'company name': 'seller_name',
  'inventory type': 'inventory_type',
  'os type': 'app_type',
  'app type': 'app_type',
  'gam partner': 'gam_partner',
  'publisher country': 'publisher_country',
  'developer company url': 'developer_company_url',
  'app website': 'app_website',
  website: 'app_website',
  tier: 'tier',
  category: 'category',
}

export const COMPANY_CREATE_TEMPLATE_HEADERS = [
  'Seller Name/Company Name', 'Inventory Type', 'OS Type', 'GAM Partner',
  'Publisher Country', 'Developer Company URL', 'Website', 'Tier', 'Category',
]

export function parseCompanyCreateWorkbook(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true })
  if (!rows.length) return { records: [], errors: [{ row: 0, message: 'Empty sheet' }] }

  let headerRowIdx = 0
  for (let i = 0; i < Math.min(5, rows.length); i += 1) {
    const joined = (rows[i] || []).map((c) => String(c || '')).join('|').toLowerCase()
    if (joined.includes('seller name') || joined.includes('company name')) {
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
      const key = COMPANY_CREATE_HEADER_MAP[String(h || '').trim().toLowerCase()]
      if (!key) return
      mapped[key] = cellStr(row[colIdx])
    })

    if (!mapped.seller_name) {
      errors.push({ row: r + 1, message: 'Seller Name is required' })
      continue
    }
    records.push({ excelRow: r + 1, ...mapped })
  }

  return { records, errors }
}

/** Bulk-*creates* bare companies (no Master Data property row) — each
 * row that matches an existing Seller Name (case-insensitive) is reported
 * as a duplicate rather than silently merged, so the uploader can see
 * exactly which rows were skipped and why. */
export async function insertCompanies(records, user) {
  let created = 0
  const rowErrors = []
  for (const rec of records) {
    const existing = await query(
      `SELECT id FROM companies WHERE LOWER(seller_name) = LOWER(:seller) LIMIT 1`,
      { seller: rec.seller_name }
    )
    if (existing.length) {
      rowErrors.push({ row: rec.excelRow, message: `"${rec.seller_name}" already exists as a company (${existing[0].id}) — skipped.` })
      continue
    }
    const { created: wasCreated } = await upsertCompany(rec, user)
    if (wasCreated) created += 1
  }
  return { created, errors: rowErrors }
}

// Header map for the Company module's bulk *update* flow — the reverse of
// CSV_COLUMNS in masterController.js's exportCompanies. Deliberately narrower
// than HEADER_MAP above: this only edits existing Master Data property rows
// (matched by "Master Data ID"), not company-level fields like name/status —
// those have their own edit surfaces. This is an intentional, explicit
// exception to "Master Data is immutable" for this one Company-module path;
// the /master-data/:id routes stay locked.
const UPDATE_HEADER_MAP = {
  'master data id': 'id',
  'app name': 'app_name',
  'domain/bundleid': 'domain_bundle_id',
  'inventory type': 'inventory_type',
  'os type': 'app_type',
  'gam partner': 'gam_partner',
  'app website': 'app_website',
  'ads.txt url': 'ads_txt_url',
  'developer company url': 'developer_company_url',
  dau: 'dau',
  mau: 'mau',
  'last 30 days downloads': 'last_30_days_downloads',
  'mediation platform': 'mediation',
  'thirdparty sdk': 'sdk_adapters',
  'top 3 countries': 'top_3_countries',
  'in app purchase': 'in_app_purchase',
  'contains ads': 'contains_ads',
  'active status': 'active_status',
  'lifetime installs': 'installs',
  tier: 'tier',
  rating: 'rating',
  reviews: 'reviews',
  'content rating': 'content_rating',
  'using gam': 'using_gam',
  'date provided': 'date_of_lead_provided',
  'uploaded by': 'lead_assigned_by',
  'provided to': 'provided_to',
}

export function parseCompanyUpdateWorkbook(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true })
  if (!rows.length) return { records: [], errors: [{ row: 0, message: 'Empty sheet' }] }

  let headerRowIdx = 0
  for (let i = 0; i < Math.min(5, rows.length); i += 1) {
    const joined = (rows[i] || []).map((c) => String(c || '')).join('|').toLowerCase()
    if (joined.includes('master data id')) {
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
      const key = UPDATE_HEADER_MAP[String(h || '').trim().toLowerCase()]
      if (!key) return
      let val = row[colIdx]
      val = key === 'date_of_lead_provided' ? excelDateToISO(val) : cellStr(val)
      mapped[key] = val
    })

    if (!mapped.id) {
      errors.push({ row: r + 1, message: 'Master Data ID is required' })
      continue
    }
    records.push({ excelRow: r + 1, ...mapped })
  }

  return { records, errors }
}

const UPDATE_FIELDS = [
  'app_name', 'domain_bundle_id', 'inventory_type', 'app_type', 'gam_partner', 'app_website',
  'ads_txt_url', 'developer_company_url', 'dau', 'mau', 'last_30_days_downloads', 'mediation', 'sdk_adapters',
  'top_3_countries', 'in_app_purchase', 'contains_ads', 'active_status', 'installs', 'tier', 'rating',
  'reviews', 'content_rating', 'using_gam', 'date_of_lead_provided', 'lead_assigned_by', 'provided_to',
]

/** Bulk-updates existing Master Data properties by ID (Company module's
 * export-edit-reupload flow). Same before/after enriched-data diff logging
 * as new uploads, since editing DAU/Mediation/etc. on an existing property
 * is exactly the kind of change that should show up in the activity log. */
export async function updateMasterDataBulk(records, user) {
  let success = 0
  const updateErrors = []

  for (const rec of records) {
    try {
      const existingRows = await query('SELECT * FROM master_data WHERE id = :id LIMIT 1', { id: rec.id })
      if (!existingRows.length) {
        updateErrors.push({ row: rec.excelRow, message: `Master Data ID ${rec.id} not found` })
        continue
      }
      const existing = existingRows[0]

      const setClauses = []
      const params = { id: rec.id }
      for (const field of UPDATE_FIELDS) {
        if (rec[field] === undefined) continue
        setClauses.push(`${field} = :${field}`)
        params[field] = rec[field] || null
      }
      if (!setClauses.length) {
        updateErrors.push({ row: rec.excelRow, message: 'No recognized columns to update' })
        continue
      }

      await query(
        `UPDATE master_data SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = :id`,
        params
      )

      await query(
        `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
         VALUES (:id, 'MasterData', :recordId, :label, 'updated', :detail, :actor, :actorId)`,
        {
          id: newId('ACT'),
          recordId: rec.id,
          label: existing.seller_name,
          detail: `${user.name} bulk-updated Master Data property via Company module`,
          actor: user.name,
          actorId: user.id,
        }
      )

      const afterRows = await query('SELECT * FROM master_data WHERE id = :id LIMIT 1', { id: rec.id })
      const changes = diffPropertyFields(existing, afterRows[0])
      for (const message of changes) {
        // module 'CompanyProperty' (not 'Company') + record_id = the
        // property's own id — this is what lets the Company Detail page show
        // each change nested inside that specific property card instead of
        // one combined company-wide list (see getCompany in masterController.js).
        await query(
          `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
           VALUES (:id, 'CompanyProperty', :recordId, :label, 'updated', :detail, :actor, :actorId)`,
          {
            id: newId('ACT'),
            recordId: existing.id,
            label: existing.app_name || existing.seller_name,
            detail: message,
            actor: user.name,
            actorId: user.id,
          }
        )
      }

      success += 1
    } catch (err) {
      updateErrors.push({ row: rec.excelRow, message: err.message })
    }
  }

  return { success, failed: updateErrors.length, errors: updateErrors }
}
