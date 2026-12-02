import crypto from 'crypto'

export const newId = (prefix) => `${prefix}-${crypto.randomBytes(6).toString('hex')}`

export const todayISO = () => new Date().toISOString().slice(0, 10)
