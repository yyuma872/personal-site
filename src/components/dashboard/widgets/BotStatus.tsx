import { WidgetHead } from './parts'

// Статус бота появится вместе с ботом (этап бота).
export function BotStatus() {
  return (
    <>
      <WidgetHead id="botStatus">
        <span className="bot-dot is-off" aria-hidden="true" />
      </WidgetHead>
      <div className="w-empty">
        <b>Не подключён</b>
        <span className="bot-meta">Статус появится в этапе бота</span>
      </div>
    </>
  )
}
