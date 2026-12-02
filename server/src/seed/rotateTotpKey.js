/**
 * Re-encrypts every stored 2FA (TOTP) secret from the current TOTP_ENC_KEY to
 * a new key, inside one transaction. Users' authenticator apps keep working —
 * only the at-rest encryption changes.
 *
 *   TOTP_ENC_KEY_NEW=<64 hex chars> node src/seed/rotateTotpKey.js [--apply]
 *
 * Without --apply it only checks that every secret decrypts with the current
 * key (dry run). After --apply, put the new key in .env as TOTP_ENC_KEY and
 * restart the API right away.
 */
import crypto from 'crypto'
import { query, getConnection } from '../config/db.js'

const ALGO = 'aes-256-gcm'
const keyOf = (hex, name) => {
  if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${name} must be 64 hex characters`)
  return Buffer.from(hex, 'hex')
}
const decrypt = (payload, key) => {
  const buf = Buffer.from(payload, 'base64')
  const d = crypto.createDecipheriv(ALGO, key, buf.subarray(0, 12))
  d.setAuthTag(buf.subarray(12, 28))
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8')
}
const encrypt = (plain, key) => {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv(ALGO, key, iv)
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64')
}

async function main() {
  const apply = process.argv.includes('--apply')
  const oldKey = keyOf(process.env.TOTP_ENC_KEY, 'TOTP_ENC_KEY')
  const newKey = keyOf(process.env.TOTP_ENC_KEY_NEW, 'TOTP_ENC_KEY_NEW')
  if (oldKey.equals(newKey)) throw new Error('New key is the same as the old one')

  const rows = await query(`SELECT id, totp_secret FROM users WHERE totp_secret IS NOT NULL AND totp_secret <> ''`)
  const updates = rows.map((r) => {
    const plain = decrypt(r.totp_secret, oldKey) // throws if any secret is unreadable -> nothing changes
    const next = encrypt(plain, newKey)
    if (decrypt(next, newKey) !== plain) throw new Error(`round-trip failed for ${r.id}`)
    return { id: r.id, next }
  })
  console.log(`${updates.length} secret(s) decrypt with the current key and re-encrypt with the new key.`)
  if (!apply) { console.log('Dry run — nothing changed. Re-run with --apply.'); process.exit(0) }

  const conn = await getConnection()
  try {
    await conn.beginTransaction()
    for (const u of updates) await conn.query('UPDATE users SET totp_secret = ? WHERE id = ?', [u.next, u.id])
    await conn.commit()
  } catch (e) {
    await conn.rollback()
    throw e
  } finally {
    conn.release()
  }
  const check = await query(`SELECT id, totp_secret FROM users WHERE totp_secret IS NOT NULL AND totp_secret <> ''`)
  for (const r of check) decrypt(r.totp_secret, newKey)
  console.log(`Applied and verified: ${check.length} secret(s) now use the new key.`)
  process.exit(0)
}
main().catch((e) => { console.error('FAILED, nothing applied:', e.message); process.exit(1) })
