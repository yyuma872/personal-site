'use client'

import { useState, type ChangeEvent } from 'react'
import { faviconUrl, MAX_FAVICON_BYTES } from '@/lib/site-settings'
import { resetFavicon, uploadFavicon } from '@/server/settings'

const FAILED = 'Не получилось сохранить. Попробуйте ещё раз.'

export function FaviconForm({ initial }: { initial: string | null }) {
  const [id, setId] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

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

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    void run(async () => {
      if (file.size > MAX_FAVICON_BYTES) return setError('Файл больше 1 МБ.')
      const form = new FormData()
      form.set('file', file)
      const res = await uploadFavicon(form)
      if (!res.ok) return setError(res.error)
      setId(res.id)
      setNote('Сохранено. Сайт уже с новой иконкой.')
    })
  }

  const reset = () =>
    run(async () => {
      await resetFavicon()
      setId(null)
      setNote('Вернулась стандартная иконка.')
    })

  return (
    <div className="set-block" data-favicon="">
      <h3 className="set-title">Иконка вкладки</h3>
      <div className="set-icon">
        {/* eslint-disable-next-line @next/next/no-img-element -- файл из своего хранилища, оптимизатор не нужен */}
        <img src={id ? faviconUrl(id, 180) : '/icon'} alt="Текущая иконка сайта" width={72} height={72} />
        <p className="small">PNG, JPG или WebP до 1 МБ, лучше квадрат от 180 px. Меняется только на сайте, не в кабинете.</p>
      </div>
      <div className="set-actions">
        <label className="btn btn-secondary btn-sm set-file" aria-disabled={busy}>
          {busy ? 'Загружаем…' : 'Выбрать файл'}
          <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={pick} />
        </label>
        {id && <button type="button" className="text-btn" disabled={busy} onClick={reset}>Вернуть стандартную</button>}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <p className="set-note" role="status">{note}</p>
    </div>
  )
}
