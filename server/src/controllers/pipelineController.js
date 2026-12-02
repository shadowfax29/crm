import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { newId } from '../utils/id.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'

/** Manual "Add Lead" — standalone creation alongside the existing Company →
 * Lead conversion pipeline. Linking an existing companyId behaves like
 * Convert to Lead (blocks that company from the Strategy pool, same as the
 * guarded conversion button); leaving it blank creates a fully independent
 * lead with its own typed-in Seller Name, not tied to any company record. */
export const createLead = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const b = req.body || {}
  const companyId = b.companyId || null
  let company = null
  if (companyId) {
    const companyRows = await query('SELECT * FROM companies WHERE id = :id LIMIT 1', { id: companyId })
    if (!companyRows.length) return res.status(404).json({ error: 'Company not found.' })
    company = companyRows[0]
  }
  const sellerName = String(b.sellerName || company?.seller_name || '').trim()
  if (!sellerName) return res.status(400).json({ error: 'Company / Seller Name is required.' })

  const id = newId('TM-LED')

  // Primary contact fields are optional free text on this form (unlike the
  // Company→Lead conversion flow, which picks from existing Contacts) — a
  // Contact row only gets created when the user actually typed one in.
  const contactName = String(b.contactName || '').trim()
  const contactEmail = String(b.contactEmail || '').trim()
  const contactPhone = String(b.contactPhone || '').trim()
  const contactLinkedin = String(b.contactLinkedin || '').trim()
  const willCreateContact = !b.primaryContactId && (contactName || contactEmail || contactPhone || contactLinkedin)
  let primaryContactId = willCreateContact ? newId('TM-CON') : (b.primaryContactId || null)

  // Lead is inserted first (contacts.lead_id has an FK to leads.id, so the
  // Lead row must exist before any Contact can reference it) — with
  // primary_contact_id left null when a new Contact is about to be created,
  // then backfilled right after that Contact insert succeeds.
  await query(
    `INSERT INTO leads (
      id, company_id, channel, seller_name, inventory_type, app_website, developer_company_url,
      publisher_country, tier, category, status, primary_contact_id, lead_source, comment,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :companyId, :channel, :sellerName, :inventoryType, :appWebsite, :developerCompanyUrl,
      :publisherCountry, :tier, :category, 'Lead - Assigned', :primaryContactId, :leadSource, :comment,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id,
      companyId,
      channel: b.channel || null,
      sellerName,
      inventoryType: b.inventoryType || company?.inventory_type || null,
      appWebsite: b.appWebsite || company?.app_website || null,
      developerCompanyUrl: b.developerCompanyUrl || company?.developer_company_url || null,
      publisherCountry: b.publisherCountry || company?.publisher_country || null,
      tier: b.tier || company?.tier || null,
      category: b.category || company?.category || null,
      primaryContactId: willCreateContact ? null : primaryContactId,
      leadSource: b.leadSource || null,
      comment: b.comment || null,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  if (willCreateContact) {
    const [firstName, ...rest] = contactName.split(/\s+/).filter(Boolean)
    await query(
      `INSERT INTO contacts (
        id, company_id, lead_id, first_name, last_name, designation, email, contact_no,
        linkedin_id, poc_country, country_code, contact_category, status,
        created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
      ) VALUES (
        :id, :companyId, :leadId, :firstName, :lastName, '', :email, :contactNo,
        :linkedinId, '', '', 'Generic', 'Active',
        :uid, :uname, :uid, :uname, :team
      )`,
      {
        id: primaryContactId,
        companyId,
        leadId: id,
        firstName: firstName || contactName || '',
        lastName: rest.join(' ') || null,
        email: contactEmail || '',
        contactNo: contactPhone || '',
        linkedinId: contactLinkedin || '',
        uid: req.user.id,
        uname: req.user.name,
        team: req.user.team,
      }
    )
    await query('UPDATE leads SET primary_contact_id = :contactId WHERE id = :id', { contactId: primaryContactId, id })
  }

  if (company && company.status !== 'Converted to Lead') {
    await query(
      `UPDATE companies SET lead_id = :leadId, status = 'Converted to Lead', updated_at = NOW() WHERE id = :id`,
      { leadId: id, id: companyId }
    )
  }

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Lead', :rid, :label, 'created', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'), rid: id, label: sellerName,
      detail: `${req.user.name} added lead "${sellerName}"`,
      actor: req.user.name, actorId: req.user.id,
    }
  )

  const rows = await query('SELECT * FROM leads WHERE id = :id', { id })
  res.status(201).json({ lead: rows[0] })
})

/** Lead → Account */
export const convertLeadToAccount = asyncHandler(async (req, res) => {
  if (!can(req.user, 'accounts', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const leads = await query('SELECT * FROM leads WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!leads.length) return res.status(404).json({ error: 'Lead not found' })
  const lead = leads[0]

  const existing = await query('SELECT id FROM accounts WHERE lead_id = :id LIMIT 1', { id: lead.id })
  if (existing.length) {
    return res.status(400).json({ error: 'Account already exists for this lead.', accountId: existing[0].id })
  }

  const accountId = newId('TM-ACC')
  await query(
    `INSERT INTO accounts (
      id, lead_id, company_id, account_name, account_type, status, country, website,
      primary_contact_id, account_owner, account_owner_id, source,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :leadId, :companyId, :name, :type, 'In Discussion', :country, :website,
      :primaryContactId, :owner, :ownerId, 'from_lead',
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id: accountId,
      leadId: lead.id,
      companyId: lead.company_id || null,
      name: lead.seller_name || lead.company_name || 'Account',
      type: lead.inventory_type || null,
      country: lead.publisher_country || null,
      website: lead.app_website || null,
      primaryContactId: lead.primary_contact_id || null,
      owner: req.user.name,
      ownerId: req.user.id,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  await query(`UPDATE leads SET status = 'Converted', updated_at = NOW() WHERE id = :id`, { id: lead.id })
  await query(
    `UPDATE contacts SET account_id = :accountId
     WHERE account_id IS NULL AND (lead_id = :leadId OR (company_id IS NOT NULL AND company_id = :companyId))`,
    { accountId, leadId: lead.id, companyId: lead.company_id || '' }
  )
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Account', :rid, :label, 'created', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: accountId,
      label: lead.seller_name,
      detail: `Account created from Lead ${lead.id}`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )

  const account = await query('SELECT * FROM accounts WHERE id = :id', { id: accountId })
  res.status(201).json({ account: account[0] })
})

/**
 * Account → Deal + IO in parallel (one deal creates IO together).
 */
export const convertAccountToDeal = asyncHandler(async (req, res) => {
  if (!can(req.user, 'deals', 'create') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const accounts = await query('SELECT * FROM accounts WHERE id = :id LIMIT 1', { id: req.params.id })
  if (!accounts.length) return res.status(404).json({ error: 'Account not found' })
  const account = accounts[0]

  const dealName = (req.body?.dealName || `${account.account_name} — Deal`).trim()
  const primaryContactId = req.body?.primaryContactId || account.primary_contact_id || null
  const dealId = newId('TM-DLS')
  const ioId = newId('TM-ION')

  await query(
    `INSERT INTO deals (
      id, account_id, lead_id, company_id, account_name, deal_name, primary_contact_id, stage,
      deal_owner_id, deal_owner_name,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :accountId, :leadId, :companyId, :accountName, :dealName, :primaryContactId, 'Lead - Assigned',
      :uid, :uname,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id: dealId,
      accountId: account.id,
      leadId: account.lead_id || null,
      companyId: account.company_id || null,
      accountName: account.account_name,
      dealName,
      primaryContactId,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  // Parallel IO with the Deal
  await query(
    `INSERT INTO insertion_orders (
      id, deal_id, account_id, version, status, generated_by,
      created_by_id, created_by_name, assigned_to_id, assigned_to_name, assigned_team
    ) VALUES (
      :id, :dealId, :accountId, 'V1.0', 'IO Internal Sent', :by,
      :uid, :uname, :uid, :uname, :team
    )`,
    {
      id: ioId,
      dealId,
      accountId: account.id,
      by: req.user.name,
      uid: req.user.id,
      uname: req.user.name,
      team: req.user.team,
    }
  )

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Deal', :rid, :label, 'created', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: dealId,
      label: dealName,
      detail: `Deal + IO created in parallel (IO ${ioId})`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )

  const deal = await query('SELECT * FROM deals WHERE id = :id', { id: dealId })
  const io = await query('SELECT * FROM insertion_orders WHERE id = :id', { id: ioId })
  res.status(201).json({ deal: deal[0], insertionOrder: io[0] })
})

export const listLeads = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const { page, pageSize, offset } = parsePagination(req.query, 10)
  const { q, status, channel, tier, bdrId } = req.query
  let where = ' WHERE 1=1'
  const params = {}
  if (q) {
    where += ' AND (l.seller_name LIKE :q OR l.id LIKE :q OR c.seller_name LIKE :q)'
    params.q = `%${q}%`
  }
  if (status) {
    where += ' AND l.status = :status'
    params.status = status
  }
  if (channel) {
    where += ' AND l.channel = :channel'
    params.channel = channel
  }
  if (tier === '__blank__') {
    where += " AND (l.tier IS NULL OR l.tier = '')"
  } else if (tier) {
    where += ' AND l.tier = :tier'
    params.tier = tier
  }
  if (bdrId) {
    where += ' AND l.created_by_id = :bdrId'
    params.bdrId = bdrId
  }

  const countRows = await query(
    `SELECT COUNT(*) AS total FROM leads l LEFT JOIN companies c ON c.id = l.company_id ${where}`,
    params
  )
  const total = countRows[0]?.total || 0

  const rows = await query(
    `SELECT l.*, c.seller_name AS company_seller
     FROM leads l LEFT JOIN companies c ON c.id = l.company_id
     ${where}
     ORDER BY l.updated_at DESC
     LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  const facets = {
    tiers: (await query(
      `SELECT DISTINCT tier AS v FROM leads WHERE tier IS NOT NULL AND tier <> '' ORDER BY v`
    )).map((r) => r.v),
    // "BDR" filter — every distinct lead owner (the BD rep who created the
    // lead), not the full users table, so the dropdown only lists people who
    // actually have leads to filter by.
    bdrs: await query(
      `SELECT DISTINCT created_by_id AS id, created_by_name AS name FROM leads
       WHERE created_by_id IS NOT NULL AND created_by_name IS NOT NULL ORDER BY created_by_name`
    ),
  }

  res.json({ data: rows, facets, ...paginationMeta(total, page, pageSize) })
})

export const getLead = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'view') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const rows = await query(
    `SELECT l.*, u.email AS owner_email, u.team AS owner_team
     FROM leads l LEFT JOIN users u ON u.id = l.created_by_id
     WHERE l.id = :id LIMIT 1`,
    { id: req.params.id }
  )
  if (!rows.length) return res.status(404).json({ error: 'Lead not found' })
  const lead = rows[0]
  const contacts = await query('SELECT * FROM contacts WHERE lead_id = :id OR company_id = :cid', {
    id: req.params.id,
    cid: lead.company_id || '',
  })
  const accountRows = await query('SELECT * FROM accounts WHERE lead_id = :id LIMIT 1', { id: lead.id })
  const activities = await query(
    `SELECT * FROM activities WHERE module = 'Lead' AND record_id = :id ORDER BY created_at DESC LIMIT 50`,
    { id: lead.id }
  )
  const notes = await query(
    `SELECT * FROM lead_notes WHERE lead_id = :id ORDER BY created_at DESC`,
    { id: lead.id }
  )
  res.json({ lead, contacts, account: accountRows[0] || null, activities, notes })
})

export const updateLead = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'edit') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const id = req.params.id
  const rows = await query('SELECT * FROM leads WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Lead not found' })
  const current = rows[0]
  const b = req.body || {}

  const nextStatus = b.status !== undefined ? b.status : current.status
  const nextPrimaryContactId = b.primaryContactId !== undefined ? (b.primaryContactId || null) : current.primary_contact_id
  const nextLeadSource = b.leadSource !== undefined ? (b.leadSource || null) : current.lead_source
  const nextChannel = b.channel !== undefined ? (b.channel || null) : current.channel
  const nextSellerName = b.sellerName !== undefined ? (String(b.sellerName || '').trim() || current.seller_name) : current.seller_name
  const nextInventoryType = b.inventoryType !== undefined ? (b.inventoryType || null) : current.inventory_type
  const nextPublisherCountry = b.publisherCountry !== undefined ? (b.publisherCountry || null) : current.publisher_country
  const nextTier = b.tier !== undefined ? (b.tier || null) : current.tier
  const nextCategory = b.category !== undefined ? (b.category || null) : current.category
  const nextAppWebsite = b.appWebsite !== undefined ? (b.appWebsite || null) : current.app_website
  const nextDeveloperCompanyUrl = b.developerCompanyUrl !== undefined ? (b.developerCompanyUrl || null) : current.developer_company_url
  const nextComment = b.comment !== undefined ? (b.comment || null) : current.comment

  if (b.primaryContactId) {
    const contactRows = await query(
      'SELECT id FROM contacts WHERE id = :id AND (lead_id = :leadId OR company_id = :companyId)',
      { id: b.primaryContactId, leadId: id, companyId: current.company_id || '' }
    )
    if (!contactRows.length) return res.status(400).json({ error: 'Selected contact is not linked to this lead.' })
  }

  await query(
    `UPDATE leads SET status = :status, primary_contact_id = :primaryContactId, lead_source = :leadSource, channel = :channel,
      seller_name = :sellerName, inventory_type = :inventoryType, publisher_country = :publisherCountry, tier = :tier,
      category = :category, app_website = :appWebsite, developer_company_url = :developerCompanyUrl, comment = :comment,
      updated_at = NOW()
     WHERE id = :id`,
    {
      id, status: nextStatus, primaryContactId: nextPrimaryContactId, leadSource: nextLeadSource, channel: nextChannel,
      sellerName: nextSellerName, inventoryType: nextInventoryType, publisherCountry: nextPublisherCountry, tier: nextTier,
      category: nextCategory, appWebsite: nextAppWebsite, developerCompanyUrl: nextDeveloperCompanyUrl, comment: nextComment,
    }
  )

  if (nextStatus !== current.status) {
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
       VALUES (:id, 'Lead', :rid, :label, 'status_changed', :detail, :actor, :actorId)`,
      {
        id: newId('ACT'), rid: id, label: current.seller_name,
        detail: `${req.user.name} changed lead status from "${current.status}" to "${nextStatus}"`,
        actor: req.user.name, actorId: req.user.id,
      }
    )

    // Re-opening a lead un-blocks the company it came from for outreach
    // again — companies.status is what POC delivery and Strategy selection
    // actually check, so this is what makes the company selectable again
    // (it can even be converted to a brand-new Lead later).
    if (nextStatus === 'ReOpened' && current.company_id) {
      const companyRows = await query('SELECT id, seller_name, status FROM companies WHERE id = :id LIMIT 1', { id: current.company_id })
      if (companyRows.length && companyRows[0].status === 'Converted to Lead') {
        await query(`UPDATE companies SET status = 'Active', updated_at = NOW() WHERE id = :id`, { id: current.company_id })
        await query(
          `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
           VALUES (:id, 'Company', :rid, :label, 'updated', :detail, :actor, :actorId)`,
          {
            id: newId('ACT'), rid: current.company_id, label: companyRows[0].seller_name,
            detail: `${req.user.name} reopened lead "${current.seller_name}" — company unblocked for outreach`,
            actor: req.user.name, actorId: req.user.id,
          }
        )
      }
    }
  }
  if (nextPrimaryContactId !== current.primary_contact_id) {
    let contactLabel = 'none'
    if (nextPrimaryContactId) {
      const c = await query('SELECT first_name, last_name FROM contacts WHERE id = :id', { id: nextPrimaryContactId })
      if (c.length) contactLabel = `${c[0].first_name}${c[0].last_name ? ` ${c[0].last_name}` : ''}`
    }
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
       VALUES (:id, 'Lead', :rid, :label, 'updated', :detail, :actor, :actorId)`,
      {
        id: newId('ACT'), rid: id, label: current.seller_name,
        detail: `${req.user.name} changed the primary lead contact to ${contactLabel}`,
        actor: req.user.name, actorId: req.user.id,
      }
    )
  }
  if (nextLeadSource !== current.lead_source) {
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
       VALUES (:id, 'Lead', :rid, :label, 'updated', :detail, :actor, :actorId)`,
      {
        id: newId('ACT'), rid: id, label: current.seller_name,
        detail: `${req.user.name} set lead source to "${nextLeadSource || '—'}"`,
        actor: req.user.name, actorId: req.user.id,
      }
    )
  }
  if (nextChannel !== current.channel) {
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
       VALUES (:id, 'Lead', :rid, :label, 'updated', :detail, :actor, :actorId)`,
      {
        id: newId('ACT'), rid: id, label: current.seller_name,
        detail: `${req.user.name} set lead type to "${nextChannel || '—'}"`,
        actor: req.user.name, actorId: req.user.id,
      }
    )
  }

  const detailFieldChanges = []
  if (nextSellerName !== current.seller_name) detailFieldChanges.push(`Company/Publisher Name to "${nextSellerName}"`)
  if (nextInventoryType !== current.inventory_type) detailFieldChanges.push(`Inventory Type to "${nextInventoryType || '—'}"`)
  if (nextPublisherCountry !== current.publisher_country) detailFieldChanges.push(`Publisher Country to "${nextPublisherCountry || '—'}"`)
  if (nextTier !== current.tier) detailFieldChanges.push(`Tier to "${nextTier || '—'}"`)
  if (nextCategory !== current.category) detailFieldChanges.push(`Category to "${nextCategory || '—'}"`)
  if (nextAppWebsite !== current.app_website) detailFieldChanges.push(`Website to "${nextAppWebsite || '—'}"`)
  if (nextDeveloperCompanyUrl !== current.developer_company_url) detailFieldChanges.push(`Developer Company URL to "${nextDeveloperCompanyUrl || '—'}"`)
  if (nextComment !== current.comment) detailFieldChanges.push('Context/Description')
  if (detailFieldChanges.length) {
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
       VALUES (:id, 'Lead', :rid, :label, 'updated', :detail, :actor, :actorId)`,
      {
        id: newId('ACT'), rid: id, label: nextSellerName,
        detail: `${req.user.name} updated ${detailFieldChanges.join(', ')}`,
        actor: req.user.name, actorId: req.user.id,
      }
    )
  }

  const updated = await query('SELECT * FROM leads WHERE id = :id', { id })
  res.json({ lead: updated[0] })
})

export const listLeadNotes = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'view') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const notes = await query('SELECT * FROM lead_notes WHERE lead_id = :id ORDER BY created_at DESC', { id: req.params.id })
  res.json({ data: notes })
})

export const createLeadNote = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'edit') && !req.user.isRoot) return res.status(403).json({ error: 'Forbidden' })
  const body = String(req.body?.body || '').trim()
  if (!body) return res.status(400).json({ error: 'Note text is required.' })
  const leadId = req.params.id
  const leadRows = await query('SELECT id, seller_name FROM leads WHERE id = :id LIMIT 1', { id: leadId })
  if (!leadRows.length) return res.status(404).json({ error: 'Lead not found' })

  const id = newId('NOTE')
  await query(
    `INSERT INTO lead_notes (id, lead_id, body, created_by_id, created_by_name, created_by_team)
     VALUES (:id, :leadId, :body, :uid, :uname, :team)`,
    { id, leadId, body, uid: req.user.id, uname: req.user.name, team: req.user.team }
  )
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Lead', :rid, :label, 'updated', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'), rid: leadId, label: leadRows[0].seller_name,
      detail: `${req.user.name} added a note`, actor: req.user.name, actorId: req.user.id,
    }
  )
  const rows = await query('SELECT * FROM lead_notes WHERE id = :id', { id })
  res.status(201).json({ note: rows[0] })
})

export const updateLeadNote = asyncHandler(async (req, res) => {
  const noteRows = await query('SELECT * FROM lead_notes WHERE id = :id AND lead_id = :leadId LIMIT 1', {
    id: req.params.noteId, leadId: req.params.id,
  })
  if (!noteRows.length) return res.status(404).json({ error: 'Note not found' })
  const note = noteRows[0]
  if (note.created_by_id !== req.user.id && !req.user.isRoot) {
    return res.status(403).json({ error: 'Only the author can edit this note.' })
  }
  const body = String(req.body?.body || '').trim()
  if (!body) return res.status(400).json({ error: 'Note text is required.' })

  await query('UPDATE lead_notes SET body = :body, updated_at = NOW() WHERE id = :id', { id: note.id, body })
  const rows = await query('SELECT * FROM lead_notes WHERE id = :id', { id: note.id })
  res.json({ note: rows[0] })
})

export const deleteLead = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'delete') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const id = req.params.id
  const rows = await query('SELECT * FROM leads WHERE id = :id LIMIT 1', { id })
  if (!rows.length) return res.status(404).json({ error: 'Lead not found' })
  const lead = rows[0]

  // Revert the originating Company back to a fresh, unconverted state so it can
  // be converted again. companies.lead_id has no FK (unlike contacts.lead_id,
  // which the DB auto-nulls via ON DELETE SET NULL), so this needs doing by hand.
  const companyRows = await query('SELECT id, seller_name FROM companies WHERE lead_id = :id LIMIT 1', { id })

  await query('DELETE FROM leads WHERE id = :id', { id })

  if (companyRows.length) {
    const company = companyRows[0]
    await query(
      `UPDATE companies SET lead_id = NULL, status = 'Active', updated_at = NOW() WHERE id = :id`,
      { id: company.id }
    )
    await query(
      `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
       VALUES (:id, 'Company', :rid, :label, 'updated', :detail, :actor, :actorId)`,
      {
        id: newId('ACT'),
        rid: company.id,
        label: company.seller_name,
        detail: `${req.user.name} deleted Lead ${id}; "${company.seller_name}" reverted to Active and can be converted to a Lead again`,
        actor: req.user.name,
        actorId: req.user.id,
      }
    )
  }

  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Lead', :rid, :label, 'deleted', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: id,
      label: lead.seller_name,
      detail: `${req.user.name} deleted lead "${lead.seller_name}"`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )
  res.json({ ok: true, message: `Lead "${lead.seller_name}" deleted.` })
})

export const assignLead = asyncHandler(async (req, res) => {
  if (!can(req.user, 'leads', 'edit') && !req.user.isRoot) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const id = req.params.id
  const { assigneeId, alsoRelated } = req.body || {}
  if (!assigneeId) return res.status(400).json({ error: 'assigneeId is required.' })

  const leadRows = await query('SELECT * FROM leads WHERE id = :id LIMIT 1', { id })
  if (!leadRows.length) return res.status(404).json({ error: 'Lead not found' })
  const lead = leadRows[0]

  const userRows = await query('SELECT id, name, team FROM users WHERE id = :id AND status = "Active" LIMIT 1', { id: assigneeId })
  if (!userRows.length) return res.status(400).json({ error: 'Selected user not found.' })
  const assignee = userRows[0]

  await query(
    `UPDATE leads SET assigned_to_id = :uid, assigned_to_name = :uname, assigned_team = :team,
      assigned_by_id = :byId, assigned_by_name = :byName, updated_at = NOW()
     WHERE id = :id`,
    { id, uid: assignee.id, uname: assignee.name, team: assignee.team, byId: req.user.id, byName: req.user.name }
  )
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, 'Lead', :rid, :label, 'assigned', :detail, :actor, :actorId)`,
    {
      id: newId('ACT'),
      rid: id,
      label: lead.seller_name,
      detail: `${req.user.name} assigned lead "${lead.seller_name}" to ${assignee.name}`,
      actor: req.user.name,
      actorId: req.user.id,
    }
  )

  if (alsoRelated) {
    await query(
      `UPDATE contacts SET assigned_to_id = :uid, assigned_to_name = :uname, assigned_team = :team
       WHERE lead_id = :id`,
      { id, uid: assignee.id, uname: assignee.name, team: assignee.team }
    )
  }

  const rows = await query('SELECT * FROM leads WHERE id = :id', { id })
  res.json({ lead: rows[0] })
})
