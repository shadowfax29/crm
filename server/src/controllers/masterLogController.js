import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { parsePagination, paginationMeta, pageMeta } from '../utils/pagination.js'
import { EXCLUDED_LOG_ACTIONS } from '../utils/activityLog.js'
import { cached } from '../utils/cache.js'
import { cachedCount } from '../utils/cachedCount.js'
import { searchCondition } from '../utils/search.js'
import { ensureSchemaFeatures } from '../utils/schemaFeatures.js'

const FACET_TTL_MS = 10 * 60 * 1000
const FACET_STALE_MS = 24 * 60 * 60 * 1000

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
    await ensureSchemaFeatures()
    // Free-text fields go through the full-text index. Module/action names
    // and user email/role name are tiny lists — matched here in memory and
    // turned into exact IN lists, so the 1M+ row table isn't scanned for them.
    const needle = String(q).toLowerCase()
    const facets = await cached('facets:master-log', FACET_TTL_MS, buildMasterLogFacets, { staleMs: FACET_STALE_MS })
    const modules = facets.modules.filter((m) => String(m).toLowerCase().includes(needle))
    const actions = facets.actions.filter((a) => String(a).toLowerCase().includes(needle))
    const actorRows = await query(
      `SELECT u.id FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.email LIKE :qa OR r.name LIKE :qa`,
      { qa: `%${q}%` }
    )
    const ors = [searchCondition({
      index: 'ft_act_search', matchCols: 'a.detail, a.record_label, a.actor, a.record_id',
      likeCols: ['a.detail', 'a.record_label', 'a.actor', 'a.record_id'], q, params, key: 'q',
    })]
    const addIn = (col, values, key) => {
      if (!values.length) return
      values.forEach((v, i) => { params[`${key}${i}`] = v })
      ors.push(`${col} IN (${values.map((_, i) => `:${key}${i}`).join(',')})`)
    }
    addIn('a.module', modules, 'qmod')
    addIn('a.action', actions, 'qact')
    addIn('a.actor_id', actorRows.map((r) => r.id), 'qusr')
    where += ` AND (${ors.join(' OR ')})`
  }

  const fromJoin = `
    FROM activities a
    LEFT JOIN users u ON u.id = a.actor_id
    LEFT JOIN roles r ON r.id = u.role_id
  `

  // activities grows by every action in the CRM (1M+ rows) — count cached
  // briefly per filter instead of re-counting the whole table on every page.
  // users/roles joins only matter when filtering by role or searching
  // email/role name — skipping them makes the count ~3x faster.
  const countFrom = roleId ? fromJoin : ' FROM activities a '
  const total = await cachedCount('activities', `SELECT COUNT(*) AS total ${countFrom} ${where}`, params)

  const rows = await query(
    `SELECT
      a.id, a.module, a.record_id, a.record_label, a.action, a.detail,
      a.actor, a.actor_id, a.created_at,
      u.email AS actor_email, u.team AS actor_team, u.title AS actor_title,
      r.id AS role_id, r.name AS role_name
     FROM (SELECT a.id ${countFrom} ${where} ORDER BY a.created_at DESC LIMIT ${pageSize} OFFSET ${offset}) page
     JOIN activities a ON a.id = page.id
     LEFT JOIN users u ON u.id = a.actor_id
     LEFT JOIN roles r ON r.id = u.role_id
     ORDER BY a.created_at DESC`,
    params
  )

  const facets = await cached('facets:master-log', FACET_TTL_MS, buildMasterLogFacets, { staleMs: FACET_STALE_MS })

  res.json({
    data: rows,
    facets,
    ...pageMeta(total, page, pageSize, offset, rows.length),
  })
})

/** Filter options for the Master Log — the module/action lists scan the whole
 * activities table, so they're cached and shared (see listMasterLog). */
export async function buildMasterLogFacets() {
  const excluded = [...EXCLUDED_LOG_ACTIONS].map((x) => `'${x}'`).join(',')
  const modules = await query(
    `SELECT DISTINCT module AS v FROM activities
     WHERE module IS NOT NULL AND module <> ''
     ORDER BY v`
  )
  const actions = await query(
    `SELECT DISTINCT action AS v FROM activities
     WHERE action IS NOT NULL AND action <> ''
       AND LOWER(action) NOT IN (${excluded})
     ORDER BY v`
  )
  // All active users/roles for the dropdowns, even ones with no activity yet.
  // Only falls back to "users/roles seen in activities" (two more full-table
  // scans) if those lists are somehow empty.
  let users = await query(`SELECT id, name, email, team FROM users WHERE status = 'Active' ORDER BY name`)
  let roles = await query(`SELECT id, name FROM roles ORDER BY name`)
  if (!users.length) {
    users = await query(
      `SELECT DISTINCT u.id, u.name, u.email, u.team
       FROM activities a JOIN users u ON u.id = a.actor_id ORDER BY u.name`
    )
  }
  if (!roles.length) {
    roles = await query(
      `SELECT DISTINCT r.id, r.name
       FROM activities a JOIN users u ON u.id = a.actor_id JOIN roles r ON r.id = u.role_id
       ORDER BY r.name`
    )
  }
  return { users, roles, modules: modules.map((r) => r.v), actions: actions.map((r) => r.v) }
}
