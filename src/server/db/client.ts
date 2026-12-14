import 'server-only'
import { Pool } from 'pg'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { getEnv } from '@/env'
import * as schema from './schema'

// Единственная точка подключения: переход на Neon = смена DATABASE_URL (или драйвера только здесь).
// Лениво: next build загружает модули маршрутов («collect page data»), а переменных при сборке нет.
let pool: Pool | undefined
let db: NodePgDatabase<typeof schema> | undefined

export function getPool(): Pool {
  return (pool ??= new Pool({ connectionString: getEnv().DATABASE_URL }))
}

export function getDb(): NodePgDatabase<typeof schema> {
  return (db ??= drizzle({ client: getPool(), schema }))
}
