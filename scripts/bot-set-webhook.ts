// npm run bot:set-webhook [-- https://site.example]
// Регистрирует webhook (secret_token, только message) и кнопку меню Mini App (/tma) в личном чате владельца.
// Базовый адрес: аргумент или BETTER_AUTH_URL; нужен https. Токен и секрет только из окружения, в вывод не попадают.
// Запуск: node (type stripping, Node ≥ 22.18).
import nextEnv from '@next/env'
import { Api } from 'grammy'

nextEnv.loadEnvConfig(process.cwd())

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const token = process.env.TELEGRAM_BOT_TOKEN || fail('Нужен TELEGRAM_BOT_TOKEN.')
const secret = process.env.TELEGRAM_WEBHOOK_SECRET || fail('Нужен TELEGRAM_WEBHOOK_SECRET.')
const owner = Number(process.env.OWNER_TG_ID)
if (!Number.isInteger(owner) || owner <= 0) fail('Нужен OWNER_TG_ID (числовой id владельца).')
const base = (process.argv[2] ?? process.env.BETTER_AUTH_URL ?? '').replace(/\/+$/, '')
if (!base.startsWith('https://')) fail('Нужен https-адрес сайта: аргументом или в BETTER_AUTH_URL (Telegram принимает webhook только по https).')

const api = new Api(token)
try {
  await api.setWebhook(`${base}/api/bot`, { secret_token: secret, allowed_updates: ['message'] })
  await api.setChatMenuButton({ chat_id: owner, menu_button: { type: 'web_app', text: 'Открыть', web_app: { url: `${base}/tma` } } })
} catch (e) {
  fail(`Telegram отклонил запрос: ${(e as Error).message.split(token).join('<token>')}`)
}
console.log(`Webhook: ${base}/api/bot\nMini App: ${base}/tma`)
