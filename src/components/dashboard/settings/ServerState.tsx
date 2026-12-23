import { getServerState } from '@/server/server-state'
import { RefreshButton } from './RefreshButton'

// Серверный компонент: проверки идут при каждом открытии и по кнопке «Обновить». Состояние названо словом, цвет только помогает.
export async function ServerState() {
  const checks = await getServerState()
  return (
    <>
      <ul className="state-list">
        {checks.map((c) => (
          <li key={c.id} className="state-row" data-check={c.id} data-state={c.state}>
            <span className="state-name">{c.label}</span>
            <span className="state-word">
              <i aria-hidden="true" />
              {c.word}
            </span>
            <span className="small state-detail">{c.detail}</span>
            {c.percent !== undefined && (
              <span className="meter state-meter" role="meter" aria-label={c.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={c.percent}>
                <i style={{ width: `${c.percent}%` }} />
              </span>
            )}
          </li>
        ))}
      </ul>
      <RefreshButton />
    </>
  )
}
