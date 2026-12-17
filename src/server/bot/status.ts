import 'server-only'
import { eq } from 'drizzle-orm'
import { getEnv } from '@/env'
import { botState, type BotState } from '@/lib/bot'
import { getDb } from '@/server/db/client'
import { botStatus } from '@/server/db/schema'

export const INBOX_KEY = 'inbox_page_id'
const LAST_UPDATE_KEY = 'last_update'

export async function getState(key: string): Promise<unknown> {
  const [row] = await getDb().select().from(botStatus).where(eq(botStatus.key, key))
  return row?.value
}

export async function setState(key: string, value: unknown): Promise<void> {
  await getDb().insert(botStatus).values({ key, value }).onConflictDoUpdate({ target: botStatus.key, set: { value } })
}

export const touchLastUpdate = (now = new Date()) => setState(LAST_UPDATE_KEY, now.toISOString())

export type BotStatusView = { state: BotState; hasToken: boolean; lastUpdateAt: string | null }

export async function getBotStatus(now = new Date()): Promise<BotStatusView> {
  const hasToken = Boolean(getEnv().TELEGRAM_BOT_TOKEN)
  const raw = await getState(LAST_UPDATE_KEY)
  const last = typeof raw === 'string' && !Number.isNaN(Date.parse(raw)) ? new Date(raw) : null
  return { state: botState({ hasToken, lastUpdateAt: last, now }), hasToken, lastUpdateAt: last?.toISOString() ?? null }
}
