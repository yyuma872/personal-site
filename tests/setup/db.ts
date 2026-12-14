import path from 'node:path'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'

// Локальная тестовая БД из scripts/db-local.sh. Пароль `dev` только для разработки.
// В CI значение приходит из DATABASE_URL_TEST (service container postgres:16).
export const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://personal_site:dev@localhost:5432/personal_site_test'

const MIGRATIONS = path.resolve(import.meta.dirname, '../../drizzle')

async function withClient<T>(url: string, fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url })
  try {
    await client.connect()
  } catch (e) {
    throw new Error(
      `Тестовая БД недоступна (${(e as Error).message}). Локально запустите scripts/db-local.sh или задайте DATABASE_URL_TEST.`,
    )
  }
  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

// Удаляет всё: таблицы приложения, enum'ы и журнал миграций drizzle.
export function resetDatabase(url: string) {
  return withClient(url, (c) =>
    c.query('drop schema if exists drizzle cascade; drop schema public cascade; create schema public;'),
  )
}

export function migrateDatabase(url: string) {
  return withClient(url, (client) => migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS }))
}

// globalSetup проекта integration: чистая БД на каждый прогон.
export default async function setup() {
  await resetDatabase(TEST_DATABASE_URL)
  await migrateDatabase(TEST_DATABASE_URL)
}
