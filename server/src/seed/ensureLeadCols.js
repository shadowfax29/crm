import dotenv from 'dotenv'
import { query } from '../config/db.js'

dotenv.config()

const cols = await query(`SHOW COLUMNS FROM leads`)
const names = cols.map((c) => c.Field)
console.log('has company_id', names.includes('company_id'))
console.log('has channel', names.includes('channel'))
if (!names.includes('company_id')) {
  await query(`ALTER TABLE leads ADD COLUMN company_id VARCHAR(64) NULL`)
  console.log('added company_id')
}
if (!names.includes('channel')) {
  await query(`ALTER TABLE leads ADD COLUMN channel ENUM('Inbound','Outbound') NULL`)
  console.log('added channel')
}
process.exit(0)
