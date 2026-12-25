// Готовит тестовую БД ДО сборки e2e: Playwright запускает webServer раньше globalSetup, а страницы сайта
// читают работы из БД на этапе `next build`. Без этого статические страницы собрались бы с пустым портфолио.
// Запуск: node (type stripping).
import { rm } from 'node:fs/promises'
import { Pool } from 'pg'
import { migrateDatabase, resetDatabase, TEST_DATABASE_URL } from '../tests/setup/db.ts'
import { seedWorks } from '../src/server/works-seed.ts'

// Кэш unstable_cache переживает сборки (.next/cache/fetch-cache): без очистки сборка взяла бы список работ прошлого прогона.
for (const dir of ['.next', '.next-on']) await rm(`${dir}/cache/fetch-cache`, { recursive: true, force: true })
if (!/_test$/.test(new URL(TEST_DATABASE_URL).pathname)) throw new Error('e2e очищает БД: нужна база с суффиксом _test')
await resetDatabase(TEST_DATABASE_URL)
await migrateDatabase(TEST_DATABASE_URL)
const pool = new Pool({ connectionString: TEST_DATABASE_URL })
try {
  await seedWorks(pool)
} finally {
  await pool.end()
}
