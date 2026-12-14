import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { authOptions } from './auth-options.ts'
import { createAuthHooks } from './auth-guard.ts'
import { ipAddressOptions } from './client-ip.ts'
import * as authSchema from './db/auth-schema.ts'

// Фабрика без 'server-only' и без чтения окружения: её используют приложение (auth.ts),
// скрипт owner:create и тесты. Расширения .ts в импортах нужны, чтобы скрипт запускался в node без сборки.
// trustedProxy обязателен: откуда брать IP для лимита, решает каждый вызывающий (TRUSTED_PROXY, client-ip.ts).
export function createAuth<S extends Record<string, unknown>>(
  db: NodePgDatabase<S>,
  { secret, baseURL, trustedProxy }: { secret: string; baseURL: string; trustedProxy: string },
) {
  return betterAuth({
    ...authOptions,
    secret,
    baseURL,
    advanced: { ipAddress: ipAddressOptions(trustedProxy) },
    database: drizzleAdapter(db, { provider: 'pg', schema: authSchema }),
    // Блокировка по аккаунту и одноразовость кода TOTP: в БД, не зависят от IP (auth-guard.ts).
    hooks: createAuthHooks(db as NodePgDatabase<Record<string, unknown>>),
  })
}

export type Auth = ReturnType<typeof createAuth>
export type Session = Auth['$Infer']['Session']
