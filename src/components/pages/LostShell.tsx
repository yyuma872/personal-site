'use client'

import { useSyncExternalStore } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import { CookieNotice } from '@/components/shell/CookieNotice'
import { SiteMenu } from '@/components/shell/SiteMenu'
import ru from '../../../messages/ru.json'

const noop = () => () => {}

// Меню и окно cookie на общей 404: адрес страницы известен только в браузере, поэтому появляются там.
export function LostShell() {
  const ready = useSyncExternalStore(noop, () => true, () => false)
  if (!ready) return null
  return (
    <NextIntlClientProvider locale="ru" messages={ru} timeZone="Asia/Almaty">
      <SiteMenu />
      <CookieNotice />
    </NextIntlClientProvider>
  )
}
