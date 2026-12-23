'use client'

import { useSyncExternalStore } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import { CookieNotice } from '@/components/shell/CookieNotice'
import { SiteMenu } from '@/components/shell/SiteMenu'
import en from '../../../messages/en.json'
import ru from '../../../messages/ru.json'

const noop = () => () => {}
const locale = () => (/^\/en(\/|$)/.test(location.pathname) ? 'en' : 'ru')

// Меню и окно cookie на общей 404: локаль известна только по адресу, поэтому появляются в браузере.
export function LostShell() {
  const lang = useSyncExternalStore(noop, locale, () => null)
  if (!lang) return null
  return (
    <NextIntlClientProvider locale={lang} messages={lang === 'en' ? en : ru} timeZone="Asia/Almaty">
      <SiteMenu />
      <CookieNotice />
    </NextIntlClientProvider>
  )
}
