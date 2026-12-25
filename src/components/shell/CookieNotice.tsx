'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'

const KEY = 'cookie-ok'
const OPEN = 'cookie:open'

const subscribe = (change: () => void) => {
  addEventListener('storage', change)
  return () => removeEventListener('storage', change)
}
const accepted = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

// Окно о cookie: статистики нет, поэтому одна кнопка. Запоминается только то, что окно закрыли.
export function CookieNotice() {
  const t = useTranslations('cookie')
  // на сервере считается закрытым: окно появляется уже в браузере
  const stored = useSyncExternalStore(subscribe, accepted, () => true)
  const [choice, setChoice] = useState<'open' | 'closed' | null>(null)

  useEffect(() => {
    const open = () => setChoice('open')
    addEventListener(OPEN, open)
    return () => removeEventListener(OPEN, open)
  }, [])

  if (choice === 'closed' || (choice === null && stored)) return null
  return (
    <div id="ck" role="region" aria-label={t('title')}>
      <b>{t('title')}</b>
      <p>{t('text')}</p>
      <button
        type="button"
        onClick={() => {
          try {
            localStorage.setItem(KEY, '1')
          } catch {}
          setChoice('closed')
        }}
      >
        {t('ok')}
      </button>
    </div>
  )
}

// «Настройки cookie» в подвале открывает окно снова.
export function CookieButton() {
  const t = useTranslations('cookie')
  return (
    <button type="button" className="lnk" onClick={() => dispatchEvent(new Event(OPEN))}>
      {t('settings')}
    </button>
  )
}
