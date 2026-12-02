import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import { query } from '../config/db.js'
import { roles, buildUsers, hashDemoPassword, DEMO_PASSWORD } from './orgData.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

async function main() {
  console.log('Seeding roles…')
  for (const r of roles) {
    await query(
      `INSERT INTO roles (id, name, description, is_system, status, privileges)
       VALUES (:id, :name, :description, :is_system, 'Active', :privileges)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         description = VALUES(description),
         privileges = VALUES(privileges),
         updated_at = CURRENT_TIMESTAMP`,
      {
        id: r.id,
        name: r.name,
        description: r.description,
        is_system: r.is_system,
        privileges: JSON.stringify(r.privileges),
      }
    )
  }

  console.log('Seeding users…')
  const hash = await hashDemoPassword()
  const users = await buildUsers(hash)

  // Replace directory (Phase 2 org is authoritative)
  await query('DELETE FROM users')
  for (const u of users) {
    await query(
      `INSERT INTO users
        (id, name, email, password_hash, role_id, team, sub_team, title, is_root, is_super, is_team_lead, status, avatar_color)
       VALUES
        (:id, :name, :email, :password_hash, :role_id, :team, :sub_team, :title, :is_root, :is_super, :is_team_lead, :status, :avatar_color)`,
      u
    )
  }

  console.log(`Seeded ${roles.length} roles and ${users.length} users.`)
  console.log(`Demo password for all users: ${DEMO_PASSWORD}`)
  process.exit(0)
}

main().catch((err) => {
  console.error('db:seed failed:', err.message)
  process.exit(1)
})
