import 'server-only'
import type { MessageEntity } from 'grammy/types'
import { getEnv } from '@/env'
import { getDb } from '@/server/db/client'
import { notifications } from '@/server/db/schema'
import { getBot } from './bot'
import { redact } from './log'

// Запись в журнал всегда; отправка в Telegram, если бот настроен. Сбой отправки не роняет вызывающий код.
// logText — что писать в журнал вместо text (чтобы чужие персональные данные не копились в ленте).
export async function notifyOwner(kind: string, text: string, { logText, entities }: { logText?: string; entities?: MessageEntity[] } = {}): Promise<void> {
  await getDb().insert(notifications).values({ kind, text: logText ?? text })
  const bot = getBot()
  const owner = getEnv().OWNER_TG_ID
  if (!bot || !owner) return
  try {
    await bot.api.sendMessage(owner, text, entities && { entities, link_preview_options: { is_disabled: true } })
  } catch (e) {
    console.error('bot: не удалось отправить уведомление', redact(e, bot.token))
  }
}
