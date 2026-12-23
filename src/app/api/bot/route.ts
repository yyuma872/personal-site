import { webhookCallback } from 'grammy'
import { getEnv } from '@/env'
import { getBot } from '@/server/bot/bot'
import { redact } from '@/server/bot/log'

// Webhook Telegram. Заголовок X-Telegram-Bot-Api-Secret-Token сверяет сам адаптер grammY: неверный или пустой даёт 401
// до обработки update. Без токена, OWNER_TG_ID или секрета бот выключен: 503.
export const dynamic = 'force-dynamic'
// Аудиофайл до 20 МБ скачивается и кладётся в хранилище до ответа Telegram (он ждёт около минуты).
export const maxDuration = 60

export async function POST(request: Request): Promise<Response> {
  const bot = getBot()
  const secretToken = getEnv().TELEGRAM_WEBHOOK_SECRET
  if (!bot || !secretToken) return new Response(null, { status: 503 })
  try {
    return await webhookCallback(bot, 'std/http', { secretToken, timeoutMilliseconds: 55_000 })(request)
  } catch (e) {
    // Тело пустое: Telegram повторит доставку, а токен в ответ не попадёт.
    console.error('bot: ошибка обработки update', redact(e, bot.token))
    return new Response(null, { status: 500 })
  }
}
