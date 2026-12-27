'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { usePlayer } from '@/components/player/PlayerProvider'
import { announceLock } from '@/lib/vault/browser'
import { closeSessions, type SessionItem } from '@/server/sessions'

const FAILED = 'Не получилось закрыть вход. Обновите страницу и попробуйте ещё раз.'
const time = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const at = (iso: string) => time.format(new Date(iso))

const ALL = 'all'

export function SessionList({ initial }: { initial: SessionItem[] }) {
  const router = useRouter()
  const { engine } = usePlayer()
  const [items, setItems] = useState(initial)
  // Что закрываем: id входа или все. Подтверждается новым кодом из телефона.
  const [target, setTarget] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const choose = (next: string | null) => {
    setTarget(next)
    setCode('')
    setError('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await closeSessions(target === ALL ? { code } : { code, id: target })
      setCode('')
      if (!res.ok) return setError(res.error)
      if (target === ALL) {
        announceLock()
        engine.destroy()
        router.replace('/dashboard/login')
        return
      }
      setItems(res.items)
      setTarget(null)
    } catch {
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  const form = (
    <form className="set-form ses-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="ses-code">Новый код из приложения на телефоне</label>
        <input
          id="ses-code"
          className="input"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6 цифр"
          autoFocus
          value={code}
          aria-invalid={!!error}
          aria-describedby={error ? 'ses-error' : undefined}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        />
        {error && <p className="field-error" id="ses-error" role="alert">{error}</p>}
      </div>
      <div className="set-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || code.length !== 6}>{target === ALL ? 'Выйти везде и здесь' : 'Закрыть вход'}</button>
        <button type="button" className="text-btn" disabled={busy} onClick={() => choose(null)}>Отмена</button>
      </div>
    </form>
  )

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
            {!s.current && target !== s.id && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} aria-label={`Закрыть вход: ${s.device}, ${at(s.createdAt)}`} onClick={() => choose(s.id)}>
                Закрыть
              </button>
            )}
            {target === s.id && form}
          </li>
        ))}
      </ul>
      {target === ALL ? form : <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => choose(ALL)}>Выйти на всех устройствах</button>}
    </div>
  )
}
