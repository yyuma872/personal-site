import type { BotStatusView } from '@/server/bot/status'
import { CLICKS_TZ } from '@/lib/dashboard/clicks'
import { WidgetHead } from './parts'

// Локаль и пояс заданы явно: сервер и браузер выдают одну строку.
const when = (iso: string) => new Date(iso).toLocaleString('ru-RU', { timeZone: CLICKS_TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function BotStatus({ bot }: { bot: BotStatusView }) {
  const title = { connected: 'Подключён', lost: 'Нет связи', off: 'Не подключён' }[bot.state]
  const meta =
    bot.state === 'off'
      ? 'Токен бота не задан'
      : bot.lastUpdateAt
        ? `Последний update: ${when(bot.lastUpdateAt)}`
        : 'Update ещё не приходил'
  return (
    <>
      <WidgetHead id="botStatus">
        <span className={`bot-dot${bot.state === 'connected' ? '' : ' is-off'}`} aria-hidden="true" />
      </WidgetHead>
      <div className="w-empty">
        <b>{title}</b>
        <span className="bot-meta">{meta}</span>
      </div>
    </>
  )
}
