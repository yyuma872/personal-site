import 'server-only'
import { getEnv } from '@/env'
import { getDb } from './db/client'
import { createAuth, type Auth } from './create-auth'

let auth: Auth | undefined

// Лениво, как и БД: при сборке переменных окружения нет, а модуль маршрута загружается.
export function getAuth(): Auth {
  if (auth) return auth
  const env = getEnv()
  return (auth = createAuth(getDb(), { secret: env.BETTER_AUTH_SECRET, baseURL: env.BETTER_AUTH_URL, trustedProxy: env.TRUSTED_PROXY }))
}
