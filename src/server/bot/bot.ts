import 'server-only'
import { Bot, type BotConfig, type Context } from 'grammy'
import { getEnv } from '@/env'
import { registerHandlers } from './handlers'

export function createBot(token: string, ownerId: number, config?: BotConfig<Context>): Bot {
  const bot = new Bot(token, config)
  registerHandlers(bot, ownerId)
  return bot
}

// Лениво: next build и сайт без токена не создают бота. Нет токена или OWNER_TG_ID: null (маршруты отвечают 503).
let cached: { token: string; bot: Bot } | undefined

export function getBot(): Bot | null {
  const { TELEGRAM_BOT_TOKEN: token, OWNER_TG_ID: owner } = getEnv()
  if (!token || !owner) return null
  if (cached?.token !== token) cached = { token, bot: createBot(token, owner) }
  return cached.bot
}
