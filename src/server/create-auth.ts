import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { authOptions } from './auth-options.ts'
import * as authSchema from './db/auth-schema.ts'

// Фабрика без 'server-only' и без чтения окружения: её используют приложение (auth.ts),
// скрипт owner:create и тесты. Расширения .ts в импортах нужны, чтобы скрипт запускался в node без сборки.
export function createAuth<S extends Record<string, unknown>>(db: NodePgDatabase<S>, { secret, baseURL }: { secret: string; baseURL: string }) {
  return betterAuth({
    ...authOptions,
    secret,
    baseURL,
    database: drizzleAdapter(db, { provider: 'pg', schema: authSchema }),
  })
}

export type Auth = ReturnType<typeof createAuth>
export type Session = Auth['$Infer']['Session']
