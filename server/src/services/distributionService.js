import { query } from '../config/db.js'
import { newId, todayISO } from '../utils/id.js'

/**
 * Distribute unassigned New leads to active POC users.
 * Oldest first (date_of_lead_provided ASC, created_at ASC).
 * Default quota: 100 per POC user per calendar day.
 */
export async function runDailyPocDistribution({ quota } = {}) {
  const dailyQuota = Number(quota || process.env.POC_DAILY_QUOTA || 100)
  const runDate = todayISO()

  const pocUsers = await query(
    `SELECT id, name FROM users
     WHERE team = 'POC' AND status = 'Active'
     ORDER BY name ASC`
  )
  if (!pocUsers.length) {
    return { runDate, assigned: 0, perUser: [], message: 'No active POC users.' }
  }

  const perUser = []
  let totalAssigned = 0

  for (const poc of pocUsers) {
    const existing = await query(
      `SELECT assigned_count FROM distribution_logs
       WHERE run_date = :runDate AND poc_user_id = :pocId LIMIT 1`,
      { runDate, pocId: poc.id }
    )
    const already = existing[0]?.assigned_count || 0
    const remaining = Math.max(0, dailyQuota - already)
    if (remaining === 0) {
      perUser.push({ pocId: poc.id, pocName: poc.name, assigned: 0, already })
      continue
    }

    const leads = await query(
      `SELECT id FROM leads
       WHERE status = 'New' AND (poc_user_id IS NULL OR poc_user_id = '')
       ORDER BY date_of_lead_provided IS NULL, date_of_lead_provided ASC, created_at ASC
       LIMIT ${remaining}`
    )

    let count = 0
    for (const lead of leads) {
      await query(
        `UPDATE leads SET
           status = 'Assigned to POC',
           poc_user_id = :pocId,
           poc_user_name = :pocName,
           assigned_to_id = :pocId,
           assigned_to_name = :pocName,
           assigned_team = 'POC',
           distributed_at = NOW(),
           updated_at = NOW()
         WHERE id = :id`,
        { pocId: poc.id, pocName: poc.name, id: lead.id }
      )
      await query(
        `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
         VALUES (:id, 'Lead', :recordId, :label, 'assigned', :detail, 'System', 'system')`,
        {
          id: newId('ACT'),
          recordId: lead.id,
          label: lead.id,
          detail: `Daily distribution: assigned to ${poc.name} (POC)`,
        }
      )
      count += 1
    }

    const newTotal = already + count
    await query(
      `INSERT INTO distribution_logs (id, run_date, poc_user_id, poc_user_name, quota, assigned_count)
       VALUES (:id, :runDate, :pocId, :pocName, :quota, :count)
       ON DUPLICATE KEY UPDATE assigned_count = :count`,
      {
        id: newId('DIST'),
        runDate,
        pocId: poc.id,
        pocName: poc.name,
        quota: dailyQuota,
        count: newTotal,
      }
    )

    totalAssigned += count
    perUser.push({ pocId: poc.id, pocName: poc.name, assigned: count, already: newTotal })
  }

  return { runDate, quota: dailyQuota, assigned: totalAssigned, perUser }
}
