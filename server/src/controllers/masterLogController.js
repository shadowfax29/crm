import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { parsePagination, paginationMeta } from '../utils/pagination.js'
import { EXCLUDED_LOG_ACTIONS } from '../utils/activityLog.js'

function isRootOnly(user) {
  return !!(user?.isRoot)
}

/**
 * Master Log — Root only. All non-view activities with filters.
 */
export const listMasterLog = asyncHandler(async (req, res) => {
  if (!isRootOnly(req.user)) {
    return res.status(403).json({ error: 'Master Log is available to Root users only.' })
  }

  const { page, pageSize, offset } = parsePagination(req.query, 20)
  const { q, actorId, roleId, module, action, from, to } = req.query

  let where = ` WHERE LOWER(a.action) NOT IN (${[...EXCLUDED_LOG_ACTIONS].map((x) => `'${x}'`).join(',')})`
  const params = {}

  if (actorId) {
    where += ' AND a.actor_id = :actorId'
    params.actorId = actorId
  }
  if (roleId) {
    where += ' AND u.role_id = :roleId'
    params.roleId = roleId
  }
  if (module) {
    where += ' AND a.module = :module'
    params.module = module
  }
  if (action) {
    where += ' AND a.action = :action'
    params.action = action
  }
  if (from) {
    where += ' AND a.created_at >= :from'
    params.from = from
  }
  if (to) {
    where += ' AND a.created_at <= :to'
    params.to = `${to} 23:59:59`
  }
  if (q) {
    where += ` AND (
      a.detail LIKE :q OR a.record_label LIKE :q OR a.actor LIKE :q
      OR a.module LIKE :q OR a.action LIKE :q OR a.record_id LIKE :q
      OR u.email LIKE :q OR r.name LIKE :q
    )`
    params.q = `%${q}%`
  }

  const fromJoin = `
    FROM activities a
    LEFT JOIN users u ON u.id = a.actor_id
    LEFT JOIN roles r ON r.id = u.role_id
  `

  const countRows = await query(`SELECT COUNT(*) AS total ${fromJoin} ${where}`, params)
  const total = countRows[0]?.total || 0

  const rows = await query(
    `SELECT
      a.id, a.module, a.record_id, a.record_label, a.action, a.detail,
      a.actor, a.actor_id, a.created_at,
      u.email AS actor_email, u.team AS actor_team, u.title AS actor_title,
      r.id AS role_id, r.name AS role_name
     ${fromJoin}
     ${where}
     ORDER BY a.created_at DESC
     LIMIT ${pageSize} OFFSET ${offset}`,
    params
  )

  const [users, roles, modules, actions] = await Promise.all([
    query(
      `SELECT DISTINCT u.id, u.name, u.email, u.team
       FROM activities a
       JOIN users u ON u.id = a.actor_id
       ORDER BY u.name`
    ),
    query(
      `SELECT DISTINCT r.id, r.name
       FROM activities a
       JOIN users u ON u.id = a.actor_id
       JOIN roles r ON r.id = u.role_id
       ORDER BY r.name`
    ),
    query(
      `SELECT DISTINCT module AS v FROM activities
       WHERE module IS NOT NULL AND module <> ''
       ORDER BY v`
    ),
    query(
      `SELECT DISTINCT action AS v FROM activities
       WHERE action IS NOT NULL AND action <> ''
         AND LOWER(action) NOT IN (${[...EXCLUDED_LOG_ACTIONS].map((x) => `'${x}'`).join(',')})
       ORDER BY v`
    ),
  ])

  // Also include all roles/users for filter dropdowns even if no activity yet
  const allUsers = await query(
    `SELECT id, name, email, team FROM users WHERE status = 'Active' ORDER BY name`
  )
  const allRoles = await query(`SELECT id, name FROM roles ORDER BY name`)

  res.json({
    data: rows,
    facets: {
      users: allUsers.length ? allUsers : users,
      roles: allRoles.length ? allRoles : roles,
      modules: modules.map((r) => r.v),
      actions: actions.map((r) => r.v),
    },
    ...paginationMeta(total, page, pageSize),
  })
})
