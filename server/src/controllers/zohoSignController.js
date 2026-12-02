import multer from 'multer'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SIGNED_DOCS_DIR = path.join(__dirname, '../../uploads/signed-docs')
fs.mkdirSync(SIGNED_DOCS_DIR, { recursive: true })

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } })
export const templateUploadMiddleware = upload.single('file')

// ── Zoho OAuth token cache ──────────────────────────────────────────────────

const DC = process.env.ZOHO_DC || 'com'
const ACCOUNTS_BASE = `https://accounts.zoho.${DC}`
const SIGN_BASE = `https://sign.zoho.${DC}/api/v1`

let _tokenCache = { token: null, exp: 0 }
let _tokenInflight = null

async function getAccessToken() {
  if (_tokenCache.token && Date.now() < _tokenCache.exp - 5 * 60_000) return _tokenCache.token
  if (_tokenInflight) return _tokenInflight
  _tokenInflight = (async () => {
    const p = new URLSearchParams({
      refresh_token: process.env.ZOHO_REFRESH_TOKEN,
      client_id:     process.env.ZOHO_CLIENT_ID,
      client_secret: process.env.ZOHO_CLIENT_SECRET,
      grant_type:    'refresh_token',
    })
    const res = await fetch(`${ACCOUNTS_BASE}/oauth/v2/token?${p}`, { method: 'POST' })
    const j = await res.json()
    if (!j.access_token) throw new Error(`Zoho token refresh failed: ${j.error || JSON.stringify(j)}`)
    _tokenCache = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 }
    return _tokenCache.token
  })().finally(() => { _tokenInflight = null })
  return _tokenInflight
}

async function zoho(path, opts = {}) {
  const token = await getAccessToken()
  const res = await fetch(`${SIGN_BASE}${path}`, {
    ...opts,
    headers: { ...(opts.headers || {}), Authorization: `Zoho-oauthtoken ${token}` },
  })
  if (res.status === 401) _tokenCache.token = null
  return res
}

function checkZohoConfig() {
  return ['ZOHO_CLIENT_ID', 'ZOHO_CLIENT_SECRET', 'ZOHO_REFRESH_TOKEN']
    .filter((k) => !process.env[k])
}

// ── IO template constants ────────────────────────────────────────────────────
// Template: 1CS-TapMind_IND_IO_App (id 455358000000077143)
// action_ids are fixed on the template — always echo them back when creating a draft.
const IO_TEMPLATE_ID = process.env.ZOHO_TEMPLATE_ID || '455358000000077143'
const IO_ACTIONS = {
  manager:   { action_id: '455358000000077169', role: 'Manager',           action_type: 'APPROVER' },
  md:        { action_id: '455358000000077171', role: 'Managing Director', action_type: 'SIGN' },
  publisher: { action_id: '455358000000077174', role: 'Publisher',         action_type: 'SIGN' },
}

// Date format Zoho Sign accepts on this template: "01 Dec 2026"
function toZohoShortDate(d) {
  if (!d) return ''
  const dt = new Date(d)
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${String(dt.getUTCDate()).padStart(2, '0')} ${months[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`
}

function contactName(c) {
  if (!c) return ''
  return [c.first_name, c.last_name].filter(Boolean).join(' ')
}

// All 23 template fields are mandatory in Zoho Sign — never send an empty string
// or Zoho rejects with error 4021. Use '-' as a placeholder for anything not yet
// in the DB; the user can correct values in Zoho Sign's edit UI before clicking Send.
const f = (v) => (v && String(v).trim()) || '-'

function buildFieldData({ deal, io, primaryContact, billingContact, salesRepEmail }) {
  const paymentWithin = io?.payment_terms ? String(io.payment_terms).replace(/\D/g, '') || '30' : '30'
  const pubName    = contactName(primaryContact)
  const billName   = contactName(billingContact) || pubName
  return {
    field_text_data: {
      'IO - Number':                 f(io?.id),
      'Company':                     f(deal.account_name),
      'Offered Solution':            f(io?.offered_solution),
      'Inventory Type':              f(io?.inventory_type),
      'Product/Ad Format':           f(io?.product_ad_format),
      'Publisher Properties':        f(io?.publisher_properties),
      'Deal Type':                   f(io?.deal_type || deal.deal_type),
      'Flight':                      io?.flight_start_date ? toZohoShortDate(io.flight_start_date) : '-',
      'Geography':                   f(io?.geography),
      'TapMind Sales Rep Name':      f(deal.deal_owner_name),
      'TapMind Sales Rep Title':     '-',
      'Sales Rep Email ID':          f(salesRepEmail),
      'Publisher Rep Name':          f(pubName),
      'Publisher Rep Title':         f(primaryContact?.seniority),
      'Publisher Rep Email':         f(primaryContact?.email),
      'Publisher Address':           '-',
      'Publisher Tax ID':            f(io?.tax_id),
      'Publisher Billing Rep Name':  f(billName),
      'Publisher Billing Rep Title': f(billingContact?.seniority || primaryContact?.seniority),
      "Publisher's Billing Email":   f(billingContact?.email || primaryContact?.email),
      'Payment within':              paymentWithin,
      'Payment threshold USD':       io?.payment_threshold ? String(io.payment_threshold) : '250',
    },
    field_date_data: {
      'Effective Date': io?.effective_date ? toZohoShortDate(io.effective_date) : toZohoShortDate(new Date()),
    },
    field_boolean_data: {},
    field_radio_data:   {},
  }
}

// Flat label→value map of all IO/deal data so any template can populate matching fields.
// Keys are lowercased for case-insensitive lookup.
function buildIoDataMap({ deal, io, primaryContact, billingContact, salesRepEmail }) {
  const pubName  = contactName(primaryContact)
  const billName = contactName(billingContact) || pubName
  const paymentWithin = io?.payment_terms ? String(io.payment_terms).replace(/\D/g, '') || '30' : '30'
  const today = toZohoShortDate(new Date())

  const textMap = {
    'io - number':                 f(io?.id),
    'company':                     f(deal.account_name),
    'company name':                f(deal.account_name),
    'account name':                f(deal.account_name),
    'campaign name':               f(io?.campaign_name),
    'offered solution':            f(io?.offered_solution),
    'inventory type':              f(io?.inventory_type),
    'product/ad format':           f(io?.product_ad_format),
    'ad format':                   f(io?.product_ad_format),
    'publisher properties':        f(io?.publisher_properties),
    'deal type':                   f(io?.deal_type || deal.deal_type),
    'flight':                      io?.flight_start_date ? toZohoShortDate(io.flight_start_date) : '-',
    'geography':                   f(io?.geography),
    'tapmind sales rep name':      f(deal.deal_owner_name),
    'sales rep name':              f(deal.deal_owner_name),
    'tapmind sales rep title':     '-',
    'sales rep email id':          f(salesRepEmail),
    'sales rep email':             f(salesRepEmail),
    'publisher rep name':          f(pubName),
    'publisher name':              f(pubName),
    'publisher rep title':         f(primaryContact?.seniority),
    'publisher rep email':         f(primaryContact?.email),
    'publisher email':             f(primaryContact?.email),
    'publisher address':           '-',
    'publisher tax id':            f(io?.tax_id),
    'tax id':                      f(io?.tax_id),
    'publisher billing rep name':  f(billName),
    'billing rep name':            f(billName),
    'publisher billing rep title': f(billingContact?.seniority || primaryContact?.seniority),
    "publisher's billing email":   f(billingContact?.email || primaryContact?.email),
    'billing email':               f(billingContact?.email || primaryContact?.email),
    'payment within':              paymentWithin,
    'payment threshold usd':       io?.payment_threshold ? String(io.payment_threshold) : '250',
    'payment threshold':           io?.payment_threshold ? String(io.payment_threshold) : '250',
  }

  const dateMap = {
    'effective date':  io?.effective_date  ? toZohoShortDate(io.effective_date)  : today,
    'start date':      io?.flight_start_date ? toZohoShortDate(io.flight_start_date) : today,
    'end date':        io?.flight_end_date  ? toZohoShortDate(io.flight_end_date)  : today,
    'flight start':    io?.flight_start_date ? toZohoShortDate(io.flight_start_date) : today,
    'flight end':      io?.flight_end_date  ? toZohoShortDate(io.flight_end_date)  : today,
    'signing date':    today,
    'date':            today,
  }

  return { textMap, dateMap }
}

function buildActions({ publisherName, publisherEmail, userEmail, userName }) {
  // During testing (ZOHO_TESTING=true) redirect all recipient emails to the
  // logged-in user so real approvers don't receive test documents.
  const testing = process.env.ZOHO_TESTING === 'true'
  const redirect = testing ? (userEmail || '') : null
  const testName = redirect ? (userName || 'Test User') : null

  return [
    {
      ...IO_ACTIONS.manager,
      recipient_name:  testName || 'Dipika Kabra',
      recipient_email: redirect || 'dipika.kabra@tapmind.com',
      verify_recipient: false,
    },
    {
      ...IO_ACTIONS.md,
      recipient_name:  testName || 'Naveen Chennala',
      recipient_email: redirect || 'naveen.chennala@tapmind.com',
      verify_recipient: false,
    },
    {
      ...IO_ACTIONS.publisher,
      recipient_name:  testName || (publisherName || 'Publisher'),
      recipient_email: redirect || (publisherEmail || ''),
      verify_recipient: false,
    },
  ]
}

// ── Controllers ──────────────────────────────────────────────────────────────

export const listTemplates = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: `Zoho Sign not configured. Missing: ${missing.join(', ')}`, code: 'ZOHO_NOT_CONFIGURED' })

  const params = encodeURIComponent(JSON.stringify({ page_context: { row_count: 50, start_index: 1 } }))
  const tplRes = await zoho(`/templates?data=${params}`)
  const tplJson = await tplRes.json()
  if (tplJson.status !== 'success') {
    return res.status(502).json({ error: `Zoho templates fetch failed: ${tplJson.message || JSON.stringify(tplJson)}` })
  }

  const orgId = process.env.ZOHO_ORG_ID || ''
  const templates = (tplJson.templates || []).map((t) => ({
    template_id:   t.template_id,
    template_name: t.template_name,
    description:   t.description || '',
    folder_name:   t.folder_name || '',
    created_time:  t.created_time,
    edit_url:      t.template_edit_url
      || (orgId ? `https://sign.zoho.${DC}/zs/${orgId}#/template/new/${t.template_id}` : null),
  }))

  res.json({ data: templates })
})

export const getTemplate = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: 'Zoho Sign not configured', code: 'ZOHO_NOT_CONFIGURED' })

  const tplRes = await zoho(`/templates/${req.params.templateId}`)
  const tplJson = await tplRes.json()
  if (tplJson.status !== 'success') {
    return res.status(502).json({ error: `Zoho template fetch failed: ${tplJson.message || JSON.stringify(tplJson)}` })
  }

  const tpl = tplJson.templates
  // Extract prefill fields with coordinates for the preview overlay
  const fields = []
  for (const doc of tpl.document_fields || []) {
    for (const f of doc.fields || []) {
      if (f.field_category === 'textfield' || f.field_category === 'datefield' || f.field_category === 'checkbox') {
        fields.push({
          label:    f.field_label,
          type:     f.field_category,
          required: !!f.is_mandatory,
          page:     f.page_no    || 1,
          x:        f.x_coord    || 0,
          y:        f.y_coord    || 0,
          width:    f.abs_width  || 100,
          height:   f.abs_height || 20,
        })
      }
    }
  }

  res.json({
    template_id:   tpl.template_id,
    template_name: tpl.template_name,
    description:   tpl.description || '',
    folder_name:   tpl.folder_name || '',
    is_sequential: tpl.is_sequential,
    expiration_days: tpl.expiration_days,
    reminder_period: tpl.reminder_period,
    actions: (tpl.actions || []).map((a) => ({
      action_id:    a.action_id,
      role:         a.role,
      action_type:  a.action_type,
      signing_order: a.signing_order,
      recipient_name:  a.recipient_name  || '',
      recipient_email: a.recipient_email || '',
    })),
    fields,
  })
})

// Returns the auto-filled value for each prefill field on a template,
// given the deal/IO/contact data for a specific deal. Used by the frontend
// to pre-populate the "Fill in required fields" panel before creating a draft.
export const getSignFieldValues = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: 'Zoho Sign not configured', code: 'ZOHO_NOT_CONFIGURED' })

  const { templateId } = req.query
  if (!templateId) return res.status(400).json({ error: 'templateId query param required' })

  const dealRows = await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!dealRows.length) return res.status(404).json({ error: 'Deal not found' })
  const deal = dealRows[0]

  // Load latest IO + its contacts
  const ioRows = await query(
    'SELECT * FROM insertion_orders WHERE deal_id = :dealId ORDER BY created_at DESC LIMIT 1',
    { dealId: deal.id },
  )
  const io = ioRows[0] || null
  let primaryContact = null, billingContact = null
  if (io?.primary_contact_id) {
    const r = await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: io.primary_contact_id })
    primaryContact = r[0] || null
  } else if (deal.primary_contact_id) {
    const r = await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: deal.primary_contact_id })
    primaryContact = r[0] || null
  }
  if (io?.billing_contact_id) {
    const r = await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: io.billing_contact_id })
    billingContact = r[0] || null
  }
  const userRows = await query('SELECT email FROM users WHERE id = :id LIMIT 1', { id: req.user.id })
  const salesRepEmail = userRows[0]?.email || ''

  // Fetch template fields
  const tplRes = await zoho(`/templates/${templateId}`)
  const tplJson = await tplRes.json()
  if (tplJson.status !== 'success') {
    return res.status(502).json({ error: `Zoho template fetch failed: ${tplJson.message || JSON.stringify(tplJson)}` })
  }
  const tpl = tplJson.templates
  const { textMap, dateMap } = buildIoDataMap({ deal, io, primaryContact, billingContact, salesRepEmail })
  const today = toZohoShortDate(new Date())

  const fields = []
  for (const doc of tpl.document_fields || []) {
    for (const field of doc.fields || []) {
      if (!field.field_label) continue
      const key = field.field_label.toLowerCase()
      let value = ''
      if (field.field_category === 'textfield') {
        const mapped = textMap[key]
        value = (mapped && mapped !== '-') ? mapped : ''
      } else if (field.field_category === 'datefield') {
        value = dateMap[key] || today
      }
      if (field.field_category === 'textfield' || field.field_category === 'datefield') {
        fields.push({
          label:    field.field_label,
          type:     field.field_category,
          required: !!field.is_mandatory,
          value,
          page:   field.page_no    || 1,
          x:      field.x_coord    || 0,
          y:      field.y_coord    || 0,
          width:  field.abs_width  || 100,
          height: field.abs_height || 20,
        })
      }
    }
  }

  // Return template actions with pre-filled recipient suggestions from deal/IO contacts
  const actions = (tpl.actions || []).map((a) => {
    let recipientName  = a.recipient_name  || ''
    let recipientEmail = a.recipient_email || ''
    // Pre-fill SIGN actions with primary contact when template has no recipient set
    if (a.action_type === 'SIGN' && !recipientEmail && primaryContact) {
      recipientName  = recipientName  || contactName(primaryContact)
      recipientEmail = primaryContact.email || ''
    }
    return {
      action_id:       a.action_id,
      role:            a.role,
      action_type:     a.action_type,
      signing_order:   a.signing_order,
      recipient_name:  recipientName,
      recipient_email: recipientEmail,
    }
  })

  res.json({ fields, actions })
})

// Proxy the template's source PDF so the frontend can render it with PDF.js.
// Zoho Sign exposes template documents at /templates/{id}/pdf.
export const getTemplatePdf = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: 'Zoho Sign not configured' })

  const pdfRes = await zoho(`/templates/${req.params.templateId}/pdf`)
  if (!pdfRes.ok) {
    const text = await pdfRes.text().catch(() => '')
    console.error('[ZohoSign] template PDF fetch failed:', pdfRes.status, text)
    return res.status(502).json({ error: `Zoho template PDF unavailable (${pdfRes.status})` })
  }
  const buf = Buffer.from(await pdfRes.arrayBuffer())
  res.set('Content-Type', 'application/pdf')
  res.set('Content-Length', buf.length)
  res.set('Cache-Control', 'private, max-age=300')
  res.send(buf)
})

export const createTemplate = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: 'Zoho Sign not configured', code: 'ZOHO_NOT_CONFIGURED' })

  if (!req.file) return res.status(400).json({ error: 'A document file (PDF or DOCX) is required.' })

  let actions
  try {
    actions = JSON.parse(req.body.actions || '[]')
  } catch {
    return res.status(400).json({ error: 'Invalid actions JSON.' })
  }
  if (!actions.length) return res.status(400).json({ error: 'At least one recipient role is required.' })

  const templateName = (req.body.template_name || '').trim()
  if (!templateName) return res.status(400).json({ error: 'Template name is required.' })

  // Spec: actions only take action_type, role, signing_order, verify_recipient.
  // recipient_name/email are NOT supported at template creation — they are set
  // when creating a document from the template.
  const payload = {
    templates: {
      template_name:   templateName,
      description:     req.body.description || '',
      is_sequential:   req.body.is_sequential !== 'false',
      expiration_days: Number(req.body.expiration_days || 30),
      email_reminders: true,
      reminder_period: Number(req.body.reminder_period || 5),
      // SIGNWITHWITNESS and PREFILL are UI-only in Zoho Sign's REST API —
      // map them to SIGN at creation; the actual type can be changed in the editor.
      actions: actions.map((a, i) => {
        const rawType = a.action_type || 'SIGN'
        const apiType = { SIGNWITHWITNESS: 'SIGN', PREFILL: 'SIGN' }[rawType] || rawType
        return {
          action_type:      apiType,
          role:             a.role || `Role ${i + 1}`,
          signing_order:    i + 1,
          verify_recipient: false,
        }
      }),
    },
  }

  const dataJson = JSON.stringify(payload)
  console.log('[ZohoSign] createTemplate payload:', dataJson)

  // Zoho Sign multipart: 'data' is a plain JSON string form field (no content-type,
  // no filename). The spec types it as "object" meaning JSON-serialized string.
  // A typed Blob with filename is treated as a second file and causes error 9039.
  const formData = new FormData()
  formData.append('data', dataJson)
  formData.append('file', new Blob([req.file.buffer], { type: req.file.mimetype }), req.file.originalname)

  const token = await getAccessToken()
  const createRes = await fetch(`${SIGN_BASE}/templates`, {
    method: 'POST',
    body: formData,
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
  })
  const createJson = await createRes.json()
  if (createJson.status !== 'success') {
    console.error('[ZohoSign] template creation failed:', JSON.stringify(createJson))
    return res.status(502).json({ error: `Zoho template creation failed: ${createJson.message || JSON.stringify(createJson)}` })
  }

  const tpl = createJson.templates
  const orgId = process.env.ZOHO_ORG_ID || ''
  const editUrl = tpl.template_edit_url
    || (orgId ? `https://sign.zoho.${DC}/zs/${orgId}#/template/new/${tpl.template_id}` : null)

  res.status(201).json({
    template_id:   tpl.template_id,
    template_name: tpl.template_name,
    edit_url:      editUrl,
  })
})

// Fetch completed signed PDF from Zoho Sign and persist it to disk.
// Called automatically when a request reaches 'completed' status.
async function fetchAndStoreSignedPdf(zohoRequestId, dbId) {
  try {
    const pdfRes = await zoho(`/requests/${zohoRequestId}/pdf`)
    if (!pdfRes.ok) {
      console.warn(`[ZohoSign] PDF fetch failed for ${zohoRequestId}: HTTP ${pdfRes.status}`)
      return null
    }
    const contentType = pdfRes.headers.get('content-type') || ''
    // Zoho may return JSON with a download URL instead of raw bytes
    if (contentType.includes('application/json')) {
      const j = await pdfRes.json()
      const downloadUrl = j.requests?.download_url || j.download_url || null
      if (!downloadUrl) {
        console.warn(`[ZohoSign] PDF response was JSON without download_url:`, JSON.stringify(j).slice(0, 200))
        return null
      }
      // Follow the download URL (no auth header needed — it's a pre-signed URL)
      const dlRes = await fetch(downloadUrl)
      if (!dlRes.ok) return null
      const buf = Buffer.from(await dlRes.arrayBuffer())
      const filePath = path.join(SIGNED_DOCS_DIR, `${zohoRequestId}.pdf`)
      fs.writeFileSync(filePath, buf)
      await query('UPDATE sign_requests SET signed_pdf_path = :p WHERE id = :id', { p: filePath, id: dbId })
      console.log(`[ZohoSign] Signed PDF stored: ${filePath}`)
      return filePath
    }
    // Raw PDF bytes
    const buf = Buffer.from(await pdfRes.arrayBuffer())
    const filePath = path.join(SIGNED_DOCS_DIR, `${zohoRequestId}.pdf`)
    fs.writeFileSync(filePath, buf)
    await query('UPDATE sign_requests SET signed_pdf_path = :p WHERE id = :id', { p: filePath, id: dbId })
    console.log(`[ZohoSign] Signed PDF stored: ${filePath}`)
    return filePath
  } catch (e) {
    console.error(`[ZohoSign] fetchAndStoreSignedPdf error:`, e.message)
    return null
  }
}

export const listSignRequests = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const rows = await query(
    'SELECT * FROM sign_requests WHERE deal_id = :dealId ORDER BY sent_at DESC',
    { dealId: req.params.id }
  )
  const data = rows.map((r) => ({
    ...r,
    actions: r.actions_json ? JSON.parse(r.actions_json) : [],
  }))
  res.json({ data })
})

export const createSignRequest = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) {
    return res.status(503).json({
      error: `Zoho Sign is not configured. Missing: ${missing.join(', ')}`,
      code: 'ZOHO_NOT_CONFIGURED',
    })
  }

  const dealRows = await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!dealRows.length) return res.status(404).json({ error: 'Deal not found' })
  const deal = dealRows[0]

  // templateId can be passed from the frontend picker; falls back to env var
  const { ioId, templateId: bodyTemplateId, extraFields, recipients: bodyRecipients, forceDraft } = req.body || {}
  const templateId = bodyTemplateId || IO_TEMPLATE_ID
  let io = null, primaryContact = null, billingContact = null

  if (ioId) {
    const ioRows = await query('SELECT * FROM insertion_orders WHERE id = :id AND deal_id = :dealId LIMIT 1', { id: ioId, dealId: deal.id })
    if (!ioRows.length) return res.status(404).json({ error: 'Insertion order not found on this deal.' })
    io = ioRows[0]
    if (io.primary_contact_id) {
      const r = await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: io.primary_contact_id })
      primaryContact = r[0] || null
    }
    if (io.billing_contact_id) {
      const r = await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: io.billing_contact_id })
      billingContact = r[0] || null
    }
  } else if (deal.primary_contact_id) {
    const r = await query('SELECT * FROM contacts WHERE id = :id LIMIT 1', { id: deal.primary_contact_id })
    primaryContact = r[0] || null
  }

  // Load the sender's email from the users table
  const userRows = await query('SELECT email FROM users WHERE id = :id LIMIT 1', { id: req.user.id })
  const salesRepEmail = userRows[0]?.email || ''

  // Fetch template details to get action_ids (required to create a document)
  const tplRes = await zoho(`/templates/${templateId}`)
  const tplJson = await tplRes.json()
  if (tplJson.status !== 'success') {
    return res.status(502).json({ error: `Zoho template fetch failed: ${tplJson.message || JSON.stringify(tplJson)}` })
  }
  const tpl = tplJson.templates

  const isIoTemplate = templateId === IO_TEMPLATE_ID
  const isTestingMode = process.env.ZOHO_TESTING === 'true'
  let fieldData, actions

  // Build field data (same logic for all templates)
  if (isIoTemplate) {
    fieldData = buildFieldData({ deal, io, primaryContact, billingContact, salesRepEmail })
  } else {
    const { textMap, dateMap } = buildIoDataMap({ deal, io, primaryContact, billingContact, salesRepEmail })
    const today = toZohoShortDate(new Date())
    const textData = {}
    const dateData = {}
    for (const doc of tpl.document_fields || []) {
      for (const field of doc.fields || []) {
        if (!field.field_label) continue
        console.log('[ZohoSign] template field:', field.field_label, '| category:', field.field_category, '| field_name:', field.field_name)
        const key = field.field_label.toLowerCase()
        if (field.field_category === 'textfield') textData[field.field_label] = textMap[key] || '-'
        else if (field.field_category === 'datefield') dateData[field.field_label] = dateMap[key] || today
      }
    }
    if (extraFields && typeof extraFields === 'object') {
      for (const [label, value] of Object.entries(extraFields)) {
        if (value !== undefined && value !== null && String(value).trim() !== '') {
          textData[label] = String(value).trim()
        }
      }
    }
    fieldData = { field_text_data: textData, field_date_data: dateData, field_boolean_data: {}, field_radio_data: {} }
    console.log('[ZohoSign] fieldData being sent:', JSON.stringify(fieldData))
  }

  // In testing mode redirect all emails to ZOHO_TEST_EMAIL (keeps real names visible for verification)
  const testEmail = process.env.ZOHO_TEST_EMAIL || salesRepEmail
  console.log('[ZohoSign] isTestingMode:', isTestingMode, '| bodyRecipients:', JSON.stringify(bodyRecipients))

  // Build actions — wizard recipients take priority; fall back to defaults
  if (bodyRecipients && Array.isArray(bodyRecipients) && bodyRecipients.length) {
    // Only template-defined roles (with action_id) are accepted by Zoho Sign.
    // Extra recipients without an action_id cause error 9077 regardless of type.
    actions = (tpl.actions || []).map((a) => {
      const r = bodyRecipients.find((x) => x.action_id === a.action_id) || {}
      return {
        action_id:        a.action_id,
        role:             a.role,
        action_type:      a.action_type,
        recipient_name:   r.name  || a.recipient_name  || '',
        recipient_email:  isTestingMode ? testEmail : (r.email || a.recipient_email || ''),
        verify_recipient: false,
      }
    })
  } else if (isIoTemplate) {
    actions = buildActions({
      publisherName:  primaryContact ? contactName(primaryContact) : '',
      publisherEmail: primaryContact?.email || '',
      userEmail:      salesRepEmail,
      userName:       req.user.name,
    })
  } else {
    actions = (tpl.actions || []).map((a) => ({
      action_id:        a.action_id,
      role:             a.role,
      action_type:      a.action_type,
      recipient_name:   primaryContact ? contactName(primaryContact) : '',
      recipient_email:  isTestingMode ? testEmail : (primaryContact?.email || ''),
      verify_recipient: false,
    }))
  }

  const requestName = `${tpl.template_name} - ${deal.account_name} - ${io?.id || deal.id}`
  const templatePayload = {
    request_name: requestName,
    actions,
    notes: `Sent from TapMind CRM by ${req.user.name}.`,
  }
  // Only include field_data for the IO template where we map all 23 fields.
  // For other templates the user fills mandatory fields in Zoho Sign's edit UI.
  templatePayload.field_data = fieldData
  const payload = { templates: templatePayload }

  // useApiTesting is independent of email redirect — it tells Zoho Sign to use
  // test credits, required on plans that don't support paid API sends.
  const useApiTesting = process.env.ZOHO_API_TESTING !== 'false'

  const isSuccess = (j) => j.status === 'success' || (j.code === 0 && j.requests?.request_id) || j.requests?.request_id
  let createJson, dbStatus, editUrl

  if (forceDraft) {
    // User explicitly chose "Save as Draft" — skip quicksend entirely
    const draftOnly = new URLSearchParams({ data: JSON.stringify(payload), is_quicksend: 'false' })
    if (useApiTesting) draftOnly.append('testing', 'true')
    createJson = await (await zoho(`/templates/${templateId}/createdocument`, { method: 'POST', body: draftOnly })).json()
    console.log('[ZohoSign] forced draft:', JSON.stringify(createJson))
    if (!isSuccess(createJson) && !createJson.requests?.request_id) {
      return res.status(502).json({ error: `Zoho draft creation failed: ${createJson.message || JSON.stringify(createJson)}`, code: createJson.code })
    }
    dbStatus = 'draft'
    editUrl = createJson.requests?.request_edit_url || null
  } else {
    // Attempt a direct send (is_quicksend=true → status inprogress).
    // On Professional plan this returns code 12000 — fall back to draft.
    const quickParams = new URLSearchParams({ data: JSON.stringify(payload), is_quicksend: 'true' })
    if (useApiTesting) quickParams.append('testing', 'true')
    createJson = await (await zoho(`/templates/${templateId}/createdocument`, { method: 'POST', body: quickParams })).json()
    console.log('[ZohoSign] quicksend:', JSON.stringify(createJson))
    dbStatus = 'inprogress'
    editUrl = null
    if (!isSuccess(createJson)) {
      const code = String(createJson.code)
      if (code === '12001') {
        return res.status(402).json({
          error: 'Monthly Zoho Sign testing credits exhausted. Credits reset on the 1st of next month. Save as Draft to review and send later from Zoho Sign.',
          code: 12001,
        })
      } else if (code === '12000') {
        return res.status(402).json({
          error: 'Your Zoho Sign plan does not support direct API send. Save as Draft to review and send from Zoho Sign.',
          code: 12000,
        })
      } else {
        return res.status(502).json({ error: `Zoho document creation failed: ${createJson.message || JSON.stringify(createJson)}`, code: createJson.code })
      }
    }
  }

  const zohoRequestId = createJson.requests?.request_id
  if (!zohoRequestId) return res.status(502).json({ error: 'Zoho returned success but no request_id.' })

  // Add extra recipients (user-added, no action_id) via post-creation API.
  // Template doc creation only accepts template-defined roles — extras must be
  // POSTed to /requests/{id}/actions/ after the document exists.
  const extraRecipients = (bodyRecipients || []).filter((r) => !r.action_id && r.email)
  for (const r of extraRecipients) {
    const addData = JSON.stringify({
      requests: {
        actions: [{
          action_type: 'VIEW',
          role: r.role || 'CC',
          recipient_name: r.name || '',
          recipient_email: isTestingMode ? testEmail : r.email,
          signing_order: r.signing_order || 99,
          verify_recipient: false,
        }],
      },
    })
    const addParams = new URLSearchParams({ data: addData })
    const addJson = await (await zoho(`/requests/${zohoRequestId}/actions/`, { method: 'POST', body: addParams })).json()
    console.log('[ZohoSign] add extra recipient', r.email, '->', JSON.stringify(addJson))
  }

  await query(
    `INSERT INTO sign_requests (deal_id, io_id, zoho_request_id, request_name, status, sent_by_name)
     VALUES (:dealId, :ioId, :zohoRequestId, :requestName, :status, :sentByName)`,
    { dealId: deal.id, ioId: io?.id || null, zohoRequestId, requestName, status: dbStatus, sentByName: req.user.name }
  )

  res.json({ editUrl, requestId: zohoRequestId, requestName, status: dbStatus })
})

export const syncSignRequests = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: 'Zoho Sign not configured', code: 'ZOHO_NOT_CONFIGURED' })

  const { id: dealId } = req.params
  const dealRows = await query('SELECT * FROM deals WHERE id = :id LIMIT 1', { id: dealId })
  if (!dealRows.length) return res.status(404).json({ error: 'Deal not found' })
  const deal = dealRows[0]

  // Fetch recent requests from Zoho Sign and filter client-side by account name or deal ID.
  // Zoho Sign's search API is unreliable with the data envelope format, so we pull
  // the latest 100 and match locally.
  const pageData = encodeURIComponent(JSON.stringify({
    page_context: { row_count: 100, start_index: 1, sort_column: 'created_time', sort_order: 'DESC' },
  }))
  const listJson = await zoho(`/requests?data=${pageData}`).then((r) => r.json())
  console.log('[ZohoSign] sync list status:', listJson.status, 'count:', listJson.page_context?.total_count)

  const allRequests = listJson.requests?.list || (Array.isArray(listJson.requests) ? listJson.requests : [])
  const accountLower = (deal.account_name || '').toLowerCase()
  const zohoRequests = allRequests.filter((r) => {
    const name = (r.request_name || '').toLowerCase()
    const customData = r.custom_data || ''
    return name.includes(accountLower) || customData.includes(deal.id)
  })
  console.log('[ZohoSign] sync matched:', zohoRequests.length, 'for account:', deal.account_name)

  if (!zohoRequests.length) return res.json({ synced: 0, requests: [] })

  // Get existing tracked request IDs for this deal
  const existing = await query('SELECT zoho_request_id FROM sign_requests WHERE deal_id = :dealId', { dealId: deal.id })
  const existingIds = new Set(existing.map((r) => r.zoho_request_id))

  let synced = 0
  for (const zr of zohoRequests) {
    const status = zr.request_status || 'inprogress'
    if (existingIds.has(zr.request_id)) {
      await query(
        `UPDATE sign_requests SET status = :status WHERE deal_id = :dealId AND zoho_request_id = :zohoId`,
        { dealId: deal.id, status, zohoId: zr.request_id }
      )
      // Fetch signed PDF if just completed and not yet stored
      if (status === 'completed') {
        const sr = await query(
          'SELECT id, signed_pdf_path FROM sign_requests WHERE deal_id = :dealId AND zoho_request_id = :zohoId LIMIT 1',
          { dealId: deal.id, zohoId: zr.request_id }
        )
        if (sr[0] && !sr[0].signed_pdf_path) {
          fetchAndStoreSignedPdf(zr.request_id, sr[0].id)
        }
      }
    } else {
      // Import new record from Zoho
      await query(
        `INSERT INTO sign_requests (deal_id, io_id, zoho_request_id, request_name, status, sent_by_name)
         VALUES (:dealId, NULL, :zohoId, :name, :status, :sentBy)`,
        { dealId: deal.id, zohoId: zr.request_id, name: zr.request_name || zr.request_id, status, sentBy: 'Zoho Sign (synced)' }
      )
      synced++
    }
  }

  const updated = await query(
    `SELECT * FROM sign_requests WHERE deal_id = :dealId ORDER BY sent_at DESC`,
    { dealId: deal.id }
  )
  res.json({ synced, requests: updated })
})

export const pollSignRequest = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: 'Zoho Sign not configured', code: 'ZOHO_NOT_CONFIGURED' })

  const { signId } = req.params
  const rows = await query('SELECT * FROM sign_requests WHERE id = :id LIMIT 1', { id: signId })
  if (!rows.length) return res.status(404).json({ error: 'Sign request not found' })
  const sr = rows[0]
  if (!sr.zoho_request_id) return res.status(400).json({ error: 'No Zoho request ID on this record.' })

  const statusRes = await zoho(`/requests/${sr.zoho_request_id}`)
  const statusJson = await statusRes.json()
  if (statusJson.status !== 'success') {
    return res.status(502).json({ error: `Zoho status fetch failed: ${statusJson.message}` })
  }

  const zohoReq = statusJson.requests
  const zohoStatus = zohoReq?.request_status || sr.status
  const completed = zohoStatus === 'completed' ? new Date() : null

  // Store recipient actions so the UI can show per-recipient status timeline
  const actions = (zohoReq?.actions || []).map((a) => ({
    role:           a.role,
    action_type:    a.action_type,
    recipient_name:  a.recipient_name,
    recipient_email: a.recipient_email,
    action_status:  a.action_status,
    signing_order:  a.signing_order,
  }))

  await query(
    `UPDATE sign_requests SET status = :status, completed_at = COALESCE(:completedAt, completed_at), actions_json = :actionsJson WHERE id = :id`,
    { id: sr.id, status: zohoStatus, completedAt: completed, actionsJson: JSON.stringify(actions) }
  )

  // Auto-fetch and store the signed PDF when the document completes
  if (zohoStatus === 'completed' && !sr.signed_pdf_path) {
    fetchAndStoreSignedPdf(sr.zoho_request_id, sr.id)
  }

  res.json({ status: zohoStatus, actions })
})

export const submitDraftRequest = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const missing = checkZohoConfig()
  if (missing.length) return res.status(503).json({ error: 'Zoho Sign not configured', code: 'ZOHO_NOT_CONFIGURED' })

  const { signId } = req.params
  const rows = await query('SELECT zoho_request_id, status FROM sign_requests WHERE id = :signId LIMIT 1', { signId })
  if (!rows.length) return res.status(404).json({ error: 'Sign request not found.' })
  const { zoho_request_id: zohoRequestId, status } = rows[0]
  if (status !== 'draft') return res.status(409).json({ error: `Cannot submit: document is already "${status}".` })

  const useApiTesting = process.env.ZOHO_API_TESTING !== 'false'
  const params = new URLSearchParams()
  if (useApiTesting) params.append('testing', 'true')

  const submitRes = await zoho(
    `/requests/${zohoRequestId}/actions/submit${useApiTesting ? '?testing=true' : ''}`,
    { method: 'POST' }
  )
  const submitJson = await submitRes.json()
  console.log('[ZohoSign] submit draft:', JSON.stringify(submitJson))

  if (submitJson.status !== 'success' && !submitJson.requests?.request_id) {
    return res.status(502).json({
      error: `Zoho Sign submit failed: ${submitJson.message || JSON.stringify(submitJson)}`,
      code: submitJson.code,
    })
  }

  await query(
    'UPDATE sign_requests SET status = :status WHERE id = :signId',
    { status: 'inprogress', signId }
  )

  res.json({ status: 'inprogress' })
})

export const downloadSignedPdf = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })

  const { signId } = req.params
  const rows = await query(
    'SELECT sr.*, d.id AS d_id FROM sign_requests sr JOIN deals d ON sr.deal_id = d.id WHERE sr.id = :id LIMIT 1',
    { id: signId }
  )
  if (!rows.length) return res.status(404).json({ error: 'Sign request not found' })
  const sr = rows[0]

  // If we have it on disk, serve it directly
  if (sr.signed_pdf_path && fs.existsSync(sr.signed_pdf_path)) {
    const filename = `${(sr.request_name || 'signed-document').replace(/[^a-z0-9_\-\s]/gi, '_')}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    return res.sendFile(sr.signed_pdf_path)
  }

  // Not yet stored — fetch on demand if completed
  if (sr.status !== 'completed') {
    return res.status(400).json({ error: 'Document is not yet completed. PDF is only available after all parties have signed.' })
  }
  if (!sr.zoho_request_id) {
    return res.status(400).json({ error: 'No Zoho request ID on this record.' })
  }

  const filePath = await fetchAndStoreSignedPdf(sr.zoho_request_id, sr.id)
  if (!filePath) {
    return res.status(502).json({ error: 'Could not retrieve the signed PDF from Zoho Sign.' })
  }
  const filename = `${(sr.request_name || 'signed-document').replace(/[^a-z0-9_\-\s]/gi, '_')}.pdf`
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.sendFile(filePath)
})
