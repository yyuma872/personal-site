// npm run db:migrate:prod. Миграции на своём сервере: в образе нет drizzle-kit, а журнал миграций у них общий.
// Запуск: node (type stripping, Node ≥ 22.18).
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  console.error('Нужна переменная DATABASE_URL.')
  process.exit(1)
}
const pool = new Pool({ connectionString })
try {
  await migrate(drizzle(pool), { migrationsFolder: 'drizzle' })
  console.log('Миграции применены.')
} finally {
  await pool.end()
}
