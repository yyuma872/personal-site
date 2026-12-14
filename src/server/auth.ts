import 'server-only'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { db } from './db/client'
import * as schema from './db/schema'
import { authOptions } from './auth-options'

export const auth = betterAuth({
  ...authOptions,
  database: drizzleAdapter(db, { provider: 'pg', schema }),
})
