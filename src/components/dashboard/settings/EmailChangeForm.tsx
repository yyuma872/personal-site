'use client'

import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { useRouter } from 'next/navigation'
import { confirmEmailChange, requestEmailChange } from '@/server/settings'

const FAILED = 'Не получилось. Обновите страницу и попробуйте ещё раз.'
const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6)

function Field({ id, label, ...input }: { id: string; label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input" required {...input} />
    </div>
  )
}

const code = { inputMode: 'numeric', autoComplete: 'one-time-code', placeholder: '6 цифр' } as const

export function EmailChangeForm({ pending }: { pending: string | null }) {
  const router = useRouter()
  const [sentTo, setSentTo] = useState(pending)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [mailed, setMailed] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  async function submit(e: FormEvent, action: () => Promise<void>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNote('')
    try {
      await action()
    } catch {
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  const request = (e: FormEvent) =>
    submit(e, async () => {
      const res = await requestEmailChange({ email, password, code: totp })
      // Код из приложения одноразовый: после любой попытки нужен новый.
      setTotp('')
      if (!res.ok) return setError(res.error)
      setPassword('')
      setSentTo(res.email)
    })

  const confirm = (e: FormEvent) =>
    submit(e, async () => {
      const res = await confirmEmailChange({ code: mailed })
      setMailed('')
      if (!res.ok) return setError(res.error)
      setSentTo(null)
      setEmail('')
      setNote(`Почта изменена на ${res.email}. Остальные сессии завершены.`)
      router.refresh()
    })

  return (
    <div className="set-block" data-email-change="">
      <h3 className="set-title">Смена почты</h3>
      {sentTo ? (
        <form className="set-form" onSubmit={confirm}>
          <p className="small">
            Код отправлен на <span className="set-value">{sentTo}</span>. Он действует 10 минут.
          </p>
          <Field id="mail-code" label="Код из письма" {...code} value={mailed} onChange={(e) => setMailed(digits(e.target.value))} />
          <div className="set-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || mailed.length !== 6}>Подтвердить</button>
            <button type="button" className="text-btn" disabled={busy} onClick={() => { setSentTo(null); setError('') }}>Начать заново</button>
          </div>
        </form>
      ) : (
        <form className="set-form" onSubmit={request}>
          <Field id="mail-new" label="Новая почта" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field id="mail-password" label="Текущий пароль" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Field id="mail-totp" label="Код из приложения" {...code} value={totp} onChange={(e) => setTotp(digits(e.target.value))} />
          <div className="set-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Проверяем…' : 'Получить код'}</button>
          </div>
        </form>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      <p className="set-note" role="status">{note}</p>
    </div>
  )
}
