import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createAuth } from '../../src/server/create-auth.ts'
import { createOwner } from '../../src/server/owner.ts'
import { seedWorks } from '../../src/server/works-seed.ts'
import { migrateDatabase, resetDatabase, TEST_DATABASE_URL } from '../setup/db.ts'
import { enableTotp } from '../setup/auth.ts'
import { E2E_AUTH_SECRET, E2E_BASE_URL, E2E_PASSWORD, E2E_USERS, FAILING_KINDS, FAILING_SIDES, totpEnv } from './support/env.ts'

// Чистая тестовая БД и пользователи для auth-тестов. Владелец создаётся без TOTP: его настраивает проект setup через экран.
export default async function globalSetup() {
  if (!/_test$/.test(new URL(TEST_DATABASE_URL).pathname)) throw new Error('e2e очищает БД: нужна база с суффиксом _test')
  await resetDatabase(TEST_DATABASE_URL)
  await migrateDatabase(TEST_DATABASE_URL)

  const pool = new Pool({ connectionString: TEST_DATABASE_URL })
  try {
    // Работы портфолио из заглушек: тесты 2a по портфолио идут на данных из БД.
    await seedWorks(pool)
    const auth = createAuth(drizzle({ client: pool }), { secret: E2E_AUTH_SECRET, baseURL: E2E_BASE_URL, trustedProxy: '' })
    for (const email of Object.values(E2E_USERS)) await createOwner(auth, { email, password: E2E_PASSWORD })
    for (const kind of FAILING_KINDS) {
      for (const side of FAILING_SIDES) await createOwner(auth, { email: `${kind}-${side}@e2e.test`, password: E2E_PASSWORD })
    }
    for (const user of ['stranger', 'wrong', 'flood'] as const) {
      process.env[totpEnv(user)] = await enableTotp(auth, E2E_USERS[user], E2E_PASSWORD)
    }
  } finally {
    await pool.end()
  }
}
