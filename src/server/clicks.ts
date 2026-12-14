import 'server-only'
import { gte } from 'drizzle-orm'
import { getDb } from './db/client'
import { orderClicks } from './db/schema'
import { almatyDay, CLICKS_DAYS, fillClicks, lastDays, type ClicksData } from '@/lib/dashboard/clicks'

export async function getClicks(now = new Date()): Promise<ClicksData> {
  const days = lastDays(almatyDay(now), CLICKS_DAYS)
  const rows = await getDb().select().from(orderClicks).where(gte(orderClicks.day, days[0]))
  return { days, counts: fillClicks(rows, days) }
}
