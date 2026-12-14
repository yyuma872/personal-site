// npm run seed:works [-- --force]
// Переносит 10 заглушек портфолио из этапа 2a в БД (DATABASE_URL из окружения или .env, как у Next.js).
// Повторный запуск безопасен: существующие работы не меняются. --force возвращает заглушки поверх правок.
// Запуск: node (type stripping, Node ≥ 22.18), поэтому импорты из src с расширением .ts.
import nextEnv from '@next/env'
import { Pool } from 'pg'
import { seedWorks } from '../src/server/works-seed.ts'

nextEnv.loadEnvConfig(process.cwd())

const url = process.env.DATABASE_URL
if (!url) {
  console.error('Нужна переменная DATABASE_URL (см. docs/project/env.md).')
  process.exit(1)
}
const pool = new Pool({ connectionString: url })
try {
  await seedWorks(pool, { overwrite: process.argv.includes('--force') })
  const { rows } = await pool.query('select count(*)::int as n from works')
  console.log(`Готово: в таблице works ${rows[0].n} работ.`)
} finally {
  await pool.end()
}
