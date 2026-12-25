import 'server-only'
import { getEnv } from '@/env'
import { secretEquals } from '@/server/bot/secret'

// Служебные адреса /api/cron/*: Authorization: Bearer <CRON_SECRET>. null — можно, иначе готовый отказ.
export function denyCron(request: Request): Response | null {
  const secret = getEnv().CRON_SECRET
  if (!secret) return new Response(null, { status: 503 })
  const auth = request.headers.get('authorization') ?? ''
  return auth.startsWith('Bearer ') && secretEquals(auth.slice(7), secret) ? null : new Response(null, { status: 401 })
}
