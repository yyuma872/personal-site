import 'server-only'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { getEnv } from '@/env'
import * as schema from './schema'

// Единственная точка подключения: переход на Neon = смена DATABASE_URL (или драйвера только здесь).
export const pool = new Pool({ connectionString: getEnv().DATABASE_URL })
export const db = drizzle({ client: pool, schema })
