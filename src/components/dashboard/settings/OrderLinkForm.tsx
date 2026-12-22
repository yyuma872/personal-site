'use client'

import { useState, type FormEvent } from 'react'
import type { OrderLink } from '@/lib/site-settings'
import { resetOrderLink, saveOrderLink } from '@/server/settings'

const KINDS = [
  { kind: 'telegram', tab: 'Telegram', label: 'Username в Telegram', placeholder: '@username или t.me/username' },
  { kind: 'url', tab: 'Другая ссылка', label: 'Адрес формы', placeholder: 'https://' },
] as const

const FAILED = 'Не получилось сохранить. Попробуйте ещё раз.'
const valueOf = (link: OrderLink | null) => (!link ? '' : link.kind === 'url' ? link.url : link.username)

export function OrderLinkForm({ initial, fallback }: { initial: OrderLink | null; fallback: string }) {
  const [saved, setSaved] = useState(initial)
  const [kind, setKind] = useState<OrderLink['kind']>(initial?.kind ?? 'telegram')
  const [values, setValues] = useState({ telegram: '', url: '', ...(initial && { [initial.kind]: valueOf(initial) }) })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const current = KINDS.find((k) => k.kind === kind)!

  async function run(action: () => Promise<void>) {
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

  const save = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const res = await saveOrderLink({ kind, value: values[kind] })
      if (!res.ok) return setError(res.error)
      setSaved(res.link)
      setValues((v) => ({ ...v, [res.link.kind]: valueOf(res.link) }))
      setNote('Сохранено. Кнопки на сайте уже ведут по новой ссылке.')
    })
  }

  const reset = () =>
    run(async () => {
      await resetOrderLink()
      setSaved(null)
      setValues({ telegram: '', url: '' })
      setNote('Вернулась стандартная ссылка.')
    })

  return (
    <form className="set-block" data-order-link="" onSubmit={save} noValidate>
      <h3 className="set-title">Кнопка «Заказать»</h3>
      <p className="small">
        Сейчас: <span className="set-value">{saved?.kind === 'url' ? saved.url : `t.me/${saved?.username ?? fallback}`}</span>
        {!saved && ' (по умолчанию)'}
      </p>
      <div className="seg seg-wide" role="group" aria-label="Куда ведёт кнопка">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => { setKind(k.kind); setError(''); setNote('') }}>
            {k.tab}
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="order-value">{current.label}</label>
        <input
          id="order-value"
          className="input"
          inputMode={kind === 'url' ? 'url' : 'text'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={current.placeholder}
          value={values[kind]}
          aria-invalid={!!error}
          aria-describedby={error ? 'order-error' : undefined}
          onChange={(e) => setValues((v) => ({ ...v, [kind]: e.target.value }))}
        />
        {error && <p className="field-error" id="order-error" role="alert">{error}</p>}
      </div>
      <div className="set-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Сохранить</button>
        {saved && <button type="button" className="text-btn" disabled={busy} onClick={reset}>Вернуть стандартную</button>}
      </div>
      <p className="set-note" role="status">{note}</p>
    </form>
  )
}
