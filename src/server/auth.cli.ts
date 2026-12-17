import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { authOptions } from './auth-options'

// Только для `npm run auth:generate`. CLI Better Auth не загружает модули с 'server-only',
// а для генерации таблиц соединение с БД не нужно. В приложении используется auth.ts.
export const auth = betterAuth({
  ...authOptions,
  database: drizzleAdapter({} as never, { provider: 'pg' }),
})
