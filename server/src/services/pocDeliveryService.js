import XLSX from 'xlsx'
import { query } from '../config/db.js'
import { newId } from '../utils/id.js'
import { sendMail } from '../utils/mail.js'
import { pocDeliveryEmail } from '../utils/emailTemplate.js'
import { todayIST, isMondayIST, isWorkingDayIST, remainingWorkingDaysThisWeekIST, nextMondayIST } from '../utils/ist.js'

// One row per company+property (a company can list several apps/sites),
// matching the full-fidelity export convention used elsewhere in Companies.
const DELIVERY_COLUMNS = [
  { header: 'Seller Name/Company Name', get: (c) => c.seller_name },
  { header: 'Inventory type', get: (c, m) => m?.inventory_type ?? c.inventory_type },
  { header: 'Domain/BundleID', get: (_c, m) => m?.domain_bundle_id },
  { header: 'App/Website Name', get: (_c, m) => m?.app_name },
  { header: 'App Website', get: (c, m) => m?.app_website ?? c.app_website },
  { header: 'Developer Company URL', get: (c, m) => m?.developer_company_url ?? c.developer_company_url },
  { header: 'Publisher Country', get: (c) => c.publisher_country },
]

/** Builds the .xlsx buffer emailed to a POC — one row per delivered
 * company+property, exactly the 7 columns the POC team asked for. */
async function buildDeliveryWorkbook(companies) {
  const companyIds = companies.map((c) => c.id)
  const placeholders = companyIds.map((_, i) => `:id${i}`).join(',')
  const idParams = Object.fromEntries(companyIds.map((id, i) => [`id${i}`, id]))
  const properties = await query(
    `SELECT * FROM master_data WHERE company_id IN (${placeholders}) ORDER BY company_id, created_at ASC`,
    idParams
  )
  const propertiesByCompany = {}
  for (const m of properties) {
    if (!propertiesByCompany[m.company_id]) propertiesByCompany[m.company_id] = []
    propertiesByCompany[m.company_id].push(m)
  }

  const aoa = [DELIVERY_COLUMNS.map((col) => col.header)]
  for (const c of companies) {
    const props = propertiesByCompany[c.id]?.length ? propertiesByCompany[c.id] : [null]
    for (const m of props) {
      aoa.push(DELIVERY_COLUMNS.map((col) => col.get(c, m) ?? ''))
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Companies')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

const DEFAULT_COUNT_PER_USER = 150
const WEEKLY_MULTIPLIER = 5 // 150/day * 5 working days = 750/week

/** Live roster — POC team members pulled straight from Access Management
 * (users + their role), not a separately-maintained list. Lazily creates a
 * default (daily) poc_settings row the first time a POC user is seen. */
export async function getPocRoster() {
  const users = await query(
    `SELECT u.id, u.name, u.email, r.data_count_per_user
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE u.team = 'POC' AND u.status = 'Active'
     ORDER BY u.name ASC`
  )

  const roster = []
  for (const u of users) {
    let settingsRows = await query('SELECT * FROM poc_settings WHERE user_id = :id', { id: u.id })
    if (!settingsRows.length) {
      await query('INSERT INTO poc_settings (user_id, frequency) VALUES (:id, "daily")', { id: u.id })
      settingsRows = [{ frequency: 'daily', pending_frequency: null, pending_effective_date: null }]
    }
    const s = settingsRows[0]
    roster.push({
      id: u.id,
      name: u.name,
      email: u.email,
      dataCountPerUser: u.data_count_per_user || DEFAULT_COUNT_PER_USER,
      frequency: s.frequency,
      pendingFrequency: s.pending_frequency,
      pendingEffectiveDate: s.pending_effective_date,
    })
  }
  return roster
}

/**
 * Change a POC user's delivery frequency, enforcing the locked-cycle rules:
 *  - Requested on a Monday: applies immediately.
 *  - daily -> weekly mid-week: applies immediately AND sends one prorated
 *    top-up covering only the remaining working days of this week (so the
 *    user doesn't get a full 750 the same week they were still on daily).
 *  - weekly -> daily mid-week: locked — stored as pending, only takes effect
 *    from next Monday, even though the request itself succeeds.
 */
export async function updatePocFrequency(userId, newFrequency, actorUser) {
  if (!['daily', 'weekly'].includes(newFrequency)) {
    throw new Error('Frequency must be daily or weekly.')
  }
  const rows = await query('SELECT * FROM poc_settings WHERE user_id = :id', { id: userId })
  const current = rows[0] || { frequency: 'daily', pending_frequency: null }

  if (current.frequency === newFrequency && !current.pending_frequency) {
    return { applied: true, immediate: true, message: `Already on ${newFrequency}.` }
  }

  if (isMondayIST()) {
    await query(
      `UPDATE poc_settings SET frequency = :f, pending_frequency = NULL, pending_effective_date = NULL WHERE user_id = :id`,
      { f: newFrequency, id: userId }
    )
    return { applied: true, immediate: true, message: `Frequency changed to ${newFrequency}, effective today.` }
  }

  if (current.frequency === 'daily' && newFrequency === 'weekly') {
    await query(
      `UPDATE poc_settings SET frequency = 'weekly', pending_frequency = NULL, pending_effective_date = NULL WHERE user_id = :id`,
      { id: userId }
    )
    const remainingDays = remainingWorkingDaysThisWeekIST()
    let topUp = null
    if (remainingDays > 0) {
      const [userRow] = await query(
        `SELECT u.id, u.name, u.email, r.data_count_per_user FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = :id`,
        { id: userId }
      )
      const perDay = userRow?.data_count_per_user || DEFAULT_COUNT_PER_USER
      topUp = await runDistributionForUser(
        { id: userRow.id, name: userRow.name, email: userRow.email },
        perDay * remainingDays,
        { frequency: 'weekly (mid-week top-up)' }
      )
    }
    return {
      applied: true,
      immediate: true,
      message: topUp
        ? `Switched to weekly. Sent a one-time top-up of ${topUp.count} companies to cover the rest of this week.`
        : `Switched to weekly, effective next cycle (no working days left this week).`,
    }
  }

  // weekly -> daily requested mid-week: locked until next Monday.
  const effectiveDate = nextMondayIST()
  await query(
    `UPDATE poc_settings SET pending_frequency = :f, pending_effective_date = :d WHERE user_id = :id`,
    { f: newFrequency, d: effectiveDate, id: userId }
  )
  return {
    applied: false,
    immediate: false,
    message: `Weekly can't switch to daily mid-cycle — this will take effect from ${effectiveDate}.`,
  }
}

/** Picks `count` companies never before delivered to any POC — half from the
 * most-recently-uploaded eligible pool ("new"), half a random sample of the
 * rest ("old"), per the "combination of new and old randomised data" rule.
 * The UNIQUE key on poc_company_deliveries.company_id is what actually
 * guarantees no company is ever sent twice, system-wide. A company that's
 * currently converted to a Lead is excluded via the `status = 'Active'`
 * check below (a converted company's status is 'Converted to Lead') — if
 * that Lead is later ReOpened, the company's status resets to 'Active' and
 * it becomes eligible again, which is why this doesn't also check
 * `lead_id` (a company can be converted more than once over its lifetime,
 * so `lead_id` alone can't tell you whether it's *currently* blocked). */
export async function selectCompaniesForDelivery(count) {
  if (count <= 0) return []
  const half = Math.ceil(count / 2)

  const newest = await query(
    `SELECT c.* FROM companies c
     WHERE c.status = 'Active' AND NOT EXISTS (SELECT 1 FROM poc_company_deliveries d WHERE d.company_id = c.id)
     ORDER BY c.created_at DESC
     LIMIT ${half}`
  )
  const picked = newest.map((c) => ({ ...c, source: 'new' }))

  const remaining = count - picked.length
  if (remaining > 0) {
    const excludeIds = picked.map((c) => c.id)
    let excludeClause = ''
    const params = {}
    if (excludeIds.length) {
      excludeClause = `AND c.id NOT IN (${excludeIds.map((_, i) => `:ex${i}`).join(',')})`
      excludeIds.forEach((id, i) => { params[`ex${i}`] = id })
    }
    const old = await query(
      `SELECT c.* FROM companies c
       WHERE c.status = 'Active' AND NOT EXISTS (SELECT 1 FROM poc_company_deliveries d WHERE d.company_id = c.id)
       ${excludeClause}
       ORDER BY RAND()
       LIMIT ${remaining}`,
      params
    )
    picked.push(...old.map((c) => ({ ...c, source: 'old' })))
  }
  return picked
}

/** Total companies still eligible for delivery to ANYONE — the same
 * `status = 'Active' AND never delivered` pool selectCompaniesForDelivery
 * draws from, so this reflects exactly how many companies are actually left
 * to hand out across the whole POC team right now. */
export async function countEligibleCompaniesForDelivery() {
  const [row] = await query(
    `SELECT COUNT(*) AS c FROM companies c
     WHERE c.status = 'Active' AND NOT EXISTS (SELECT 1 FROM poc_company_deliveries d WHERE d.company_id = c.id)`
  )
  return row?.c || 0
}

/** Splits `total` into `n` shares as evenly as possible (remainder goes to
 * the first few shares), e.g. splitEvenly(13, 3) -> [5, 4, 4]. */
function splitEvenly(total, n) {
  const base = Math.floor(total / n)
  const remainder = total % n
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0))
}

/** Selects, assigns, emails, and logs one delivery for one POC user. */
export async function runDistributionForUser(pocUser, count, { frequency = 'daily' } = {}) {
  const runDate = todayIST()
  const companies = await selectCompaniesForDelivery(count)

  if (!companies.length) {
    await query(
      `INSERT INTO poc_email_logs (id, poc_user_id, poc_user_name, poc_email, run_date, frequency, company_count, status, error_message)
       VALUES (:id, :uid, :uname, :email, :runDate, :frequency, 0, 'failed', 'No eligible companies left to distribute.')`,
      { id: newId('ACT'), uid: pocUser.id, uname: pocUser.name, email: pocUser.email, runDate, frequency }
    )
    return { count: 0, sent: false }
  }

  for (const c of companies) {
    await query(
      `INSERT INTO poc_company_deliveries (id, company_id, poc_user_id, poc_user_name, run_date, source)
       VALUES (:id, :companyId, :pocId, :pocName, :runDate, :source)`,
      { id: newId('PCD'), companyId: c.id, pocId: pocUser.id, pocName: pocUser.name, runDate, source: c.source }
    )
  }

  const { html, text } = pocDeliveryEmail({ name: pocUser.name, companyCount: companies.length, runDate, frequency })
  let sent = false
  let errorMessage = null
  try {
    const workbookBuffer = await buildDeliveryWorkbook(companies)
    const result = await sendMail({
      to: pocUser.email,
      subject: `TapMind CRM — ${companies.length} companies (${frequency}, ${runDate})`,
      html,
      text,
      attachments: [{
        filename: `poc-companies-${runDate}.xlsx`,
        content: workbookBuffer,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }],
    })
    sent = result.sent
    if (!sent) errorMessage = 'SMTP not configured — email not sent.'
  } catch (err) {
    errorMessage = err.message
  }

  await query(
    `INSERT INTO poc_email_logs (id, poc_user_id, poc_user_name, poc_email, run_date, frequency, company_count, status, error_message)
     VALUES (:id, :uid, :uname, :email, :runDate, :frequency, :count, :status, :error)`,
    {
      id: newId('ACT'),
      uid: pocUser.id,
      uname: pocUser.name,
      email: pocUser.email,
      runDate,
      frequency,
      count: companies.length,
      status: sent ? 'sent' : 'failed',
      error: errorMessage,
    }
  )

  return { count: companies.length, sent }
}

/** Manual "Run Now" entry point — processes every active POC user who is due
 * today (daily -> every working day; weekly -> Monday only), applying any
 * pending frequency transitions whose effective date has arrived first.
 *
 * Each due user's normal entitlement is their own quota (dataCountPerUser,
 * x5 for weekly) — but selectCompaniesForDelivery draws from one shared,
 * never-repeats-a-company pool, so processing users one-by-one up to their
 * full quota would let whoever runs first exhaust a small pool and leave
 * everyone after them with zero. When the whole eligible pool can't cover
 * every due user's full quota, split what's actually available evenly
 * across them instead — e.g. 13 eligible companies and 3 due POC users
 * gives 5/4/4, not 13/0/0. */
export async function runPocDistribution() {
  if (!isWorkingDayIST()) {
    return { ran: false, message: 'Today is a weekend — no distribution runs Sat/Sun.', results: [] }
  }
  const monday = isMondayIST()
  const roster = await getPocRoster()
  const results = []
  const due = []

  for (const poc of roster) {
    if (monday && poc.pendingFrequency && poc.pendingEffectiveDate && poc.pendingEffectiveDate <= todayIST()) {
      await query(
        `UPDATE poc_settings SET frequency = :f, pending_frequency = NULL, pending_effective_date = NULL WHERE user_id = :id`,
        { f: poc.pendingFrequency, id: poc.id }
      )
      poc.frequency = poc.pendingFrequency
    }

    const isDue = poc.frequency === 'daily' || (poc.frequency === 'weekly' && monday)
    if (!isDue) {
      results.push({ pocId: poc.id, pocName: poc.name, skipped: true, reason: `Weekly — next run on Monday.` })
      continue
    }
    const fullQuota = poc.frequency === 'weekly' ? poc.dataCountPerUser * WEEKLY_MULTIPLIER : poc.dataCountPerUser
    due.push({ poc, fullQuota })
  }

  if (!due.length) return { ran: true, runDate: todayIST(), results }

  const totalNeeded = due.reduce((sum, d) => sum + d.fullQuota, 0)
  const totalEligible = await countEligibleCompaniesForDelivery()
  const shortfall = totalEligible < totalNeeded
  const shares = shortfall ? splitEvenly(totalEligible, due.length) : due.map((d) => d.fullQuota)

  for (let i = 0; i < due.length; i += 1) {
    const { poc } = due[i]
    const outcome = await runDistributionForUser(poc, shares[i], { frequency: poc.frequency })
    results.push({ pocId: poc.id, pocName: poc.name, ...outcome })
  }

  return {
    ran: true,
    runDate: todayIST(),
    results,
    note: shortfall
      ? `Only ${totalEligible} eligible compan${totalEligible === 1 ? 'y was' : 'ies were'} available — split evenly across ${due.length} POC user(s) instead of each getting their full quota.`
      : undefined,
  }
}
