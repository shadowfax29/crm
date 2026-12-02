import { query } from '../config/db.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { can } from '../middleware/auth.js'
import { getPocRoster, updatePocFrequency, runPocDistribution } from '../services/pocDeliveryService.js'

function canManagePoc(user) {
  return user.isRoot || can(user, 'pocDelivery', 'view')
}

export const listPocRoster = asyncHandler(async (req, res) => {
  if (!canManagePoc(req.user)) return res.status(403).json({ error: 'Forbidden' })
  const roster = await getPocRoster()
  res.json({ data: roster })
})

export const updatePocUserFrequency = asyncHandler(async (req, res) => {
  if (!req.user.isRoot && !can(req.user, 'pocDelivery', 'edit')) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const { frequency } = req.body || {}
  const result = await updatePocFrequency(req.params.userId, frequency, req.user)
  res.json(result)
})

export const runPocDistributionNow = asyncHandler(async (req, res) => {
  if (!req.user.isRoot && !can(req.user, 'pocDelivery', 'edit')) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  const result = await runPocDistribution()
  res.json(result)
})

export const listPocEmailLogs = asyncHandler(async (req, res) => {
  if (!canManagePoc(req.user)) return res.status(403).json({ error: 'Forbidden' })
  const rows = await query(
    `SELECT * FROM poc_email_logs ORDER BY created_at DESC LIMIT 200`
  )
  res.json({ data: rows })
})
