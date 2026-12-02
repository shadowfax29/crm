import { query } from '../config/db.js'
import { newId } from '../utils/id.js'

/** Actions that should never appear in Master Log (page views). */
export const EXCLUDED_LOG_ACTIONS = new Set(['view', 'viewed', 'open', 'opened'])

/**
 * Persist a user action for Master Log / record timelines.
 * Skips view-type actions.
 */
export async function logActivity({
  module,
  recordId,
  recordLabel,
  action,
  detail,
  user,
}) {
  const act = String(action || '').trim().toLowerCase()
  if (!act || EXCLUDED_LOG_ACTIONS.has(act)) return null

  const id = newId('ACT')
  await query(
    `INSERT INTO activities (id, module, record_id, record_label, action, detail, actor, actor_id)
     VALUES (:id, :module, :rid, :label, :action, :detail, :actor, :actorId)`,
    {
      id,
      module: String(module || 'System').slice(0, 64),
      rid: String(recordId || 'system').slice(0, 64),
      label: recordLabel ? String(recordLabel).slice(0, 255) : null,
      action: String(action).slice(0, 64),
      detail: detail || null,
      actor: user?.name || 'System',
      actorId: user?.id || null,
    }
  )
  return id
}
