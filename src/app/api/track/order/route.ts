import { sql } from 'drizzle-orm'
import { getDb } from '@/server/db/client'
import { orderClicks } from '@/server/db/schema'
import { almatyDay } from '@/lib/dashboard/clicks'
import { clientIp } from '@/server/client-ip'
import { createRateLimiter, isOwnRequest } from '@/server/track'

// Анонимный счётчик: в БД только день по Алматы и число. IP не пишется ни в БД, ни в лог.
const limiter = createRateLimiter({ limit: 30, windowMs: 60_000 })
export const resetLimiter = () => limiter.reset() // для тестов

export async function POST(request: Request) {
  if (!isOwnRequest(request.headers)) return new Response(null, { status: 403 })
  if (!limiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  await getDb()
    .insert(orderClicks)
    .values({ day: almatyDay(new Date()), count: 1 })
    .onConflictDoUpdate({ target: orderClicks.day, set: { count: sql`${orderClicks.count} + 1` } })
  return new Response(null, { status: 204 })
}
