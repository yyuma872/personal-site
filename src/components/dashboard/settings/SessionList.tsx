'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { usePlayer } from '@/components/player/PlayerProvider'
import { announceLock } from '@/lib/vault/browser'
import { closeAllSessions, closeSession, type SessionItem } from '@/server/sessions'

const FAILED = 'Не получилось закрыть вход. Попробуйте ещё раз.'
const time = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const at = (iso: string) => time.format(new Date(iso))

export function SessionList({ initial }: { initial: SessionItem[] }) {
  const router = useRouter()
  const { engine } = usePlayer()
  const [items, setItems] = useState(initial)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch {
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  const closeAll = () =>
    run(async () => {
      await closeAllSessions()
      announceLock()
      engine.destroy()
      router.replace('/dashboard/login')
    })

  return (
    <div className="set-block" data-sessions="">
      <h3 className="set-title">Где выполнен вход</h3>
      <p className="small">Браузеры и приложение на компьютере. Закройте незнакомый вход или вход с потерянного устройства.</p>
      <ul className="ses">
        {items.map((s) => (
          <li key={s.id} className="ses-row" data-session={s.id}>
            <div>
              <p className="set-value">{s.device}{s.current && <span className="ses-me">это устройство</span>}</p>
              <p className="small">
                Вход {at(s.createdAt)}{s.ip && `, IP ${s.ip}`}. Закроется сам {at(s.expiresAt)}, если не заходить
              </p>
            </div>
            {!s.current && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                aria-label={`Закрыть вход: ${s.device}, ${at(s.createdAt)}`}
                onClick={() => run(async () => setItems(await closeSession(s.id)))}
              >
                Закрыть
              </button>
            )}
          </li>
        ))}
      </ul>
      {asking ? (
        <div className="set-actions" role="group" aria-label="Выйти на всех устройствах?">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={closeAll}>Да, выйти везде и здесь</button>
          <button type="button" className="text-btn" disabled={busy} onClick={() => setAsking(false)}>Отмена</button>
        </div>
      ) : (
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setAsking(true)}>Выйти на всех устройствах</button>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  )
}
