import { eq, lt, sql } from 'drizzle-orm'
import { getEnv } from '@/env'
import { almatyDay, lastDays } from '@/lib/dashboard/clicks'
import { clicksText } from '@/lib/bot'
import { notifyOwner } from '@/server/bot/notify'
import { secretEquals } from '@/server/bot/secret'
import { getDb } from '@/server/db/client'
import { purgeLeadHits, purgeOldLeads } from '@/server/leads-intake'
import { cleanupUploads } from '@/server/music-store'
import { syncAllProjects } from '@/server/projects-sync'
import { orderClicks, processedUpdates, vaultHistory } from '@/server/db/schema'

// Ежедневная задача (Vercel Cron шлёт GET с Authorization: Bearer $CRON_SECRET; на VPS то же делает системный cron).
export const dynamic = 'force-dynamic'
export const maxDuration = 60
const SYNC_BUDGET_MS = 30_000 // после него новые проекты не начинаются
const KEEP_UPDATES_DAYS = 7
// Старые обёртки открываются старым паролем: храним, только пока владелец может заметить чужую замену.
const KEEP_VAULT_DAYS = 30

export async function GET(request: Request): Promise<Response> {
  const secret = getEnv().CRON_SECRET
  if (!secret) return new Response(null, { status: 503 })
  const auth = request.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ') || !secretEquals(auth.slice(7), secret)) return new Response(null, { status: 401 })

  const db = getDb()
  const yesterday = lastDays(almatyDay(new Date()), 2)[0]
  const [row] = await db.select({ count: orderClicks.count }).from(orderClicks).where(eq(orderClicks.day, yesterday))
  const purged = await db
    .delete(processedUpdates)
    .where(lt(processedUpdates.at, sql`now() - make_interval(days => ${KEEP_UPDATES_DAYS})`))
    .returning({ id: processedUpdates.updateId })
  await db.delete(vaultHistory).where(lt(vaultHistory.replacedAt, sql`now() - make_interval(days => ${KEEP_VAULT_DAYS})`))
  const uploads = await cleanupUploads()
  await notifyOwner('daily', clicksText(row?.count ?? 0))
  // Второстепенная очистка не должна сорвать отчёт и синхронизацию.
  await purgeLeadHits().catch((e: { name?: string }) => console.error('cron: lead_hits', e.name))
  await purgeOldLeads().catch((e: { name?: string }) => console.error('cron: leads', e.name))
  // Проекты после отчёта бота: долгий или упавший GitHub его не задерживает.
  const sync = await syncAllProjects(SYNC_BUDGET_MS)
  return Response.json({ ok: true, purged: purged.length, uploads, ...sync })
}
