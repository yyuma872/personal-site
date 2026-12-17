import 'server-only'
import { getEnv } from '@/env'
import { getDb } from '@/server/db/client'
import { notifications } from '@/server/db/schema'
import { getBot } from './bot'
import { redact } from './log'

// Запись в журнал всегда; отправка в Telegram, если бот настроен. Сбой отправки не роняет вызывающий код.
export async function notifyOwner(kind: string, text: string): Promise<void> {
  await getDb().insert(notifications).values({ kind, text })
  const bot = getBot()
  const owner = getEnv().OWNER_TG_ID
  if (!bot || !owner) return
  try {
    await bot.api.sendMessage(owner, text)
  } catch (e) {
    console.error('bot: не удалось отправить уведомление', redact(e, bot.token))
  }
}
