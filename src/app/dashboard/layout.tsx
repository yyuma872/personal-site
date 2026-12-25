import type { ReactNode } from 'react'
import { headers } from 'next/headers'
import type { Metadata, Viewport } from 'next'
import { ThemeScript } from '@/components/theme/ThemeScript'
import { THEME_BG } from '@/components/theme/theme'
import { fontVariables } from '@/styles/fonts'
import '@/styles/tokens.css'
import '@/styles/globals.css'
import '@/styles/shell.css'
import '@/styles/dashboard.css'
import '@/styles/cabinet.css'

// Второй корневой layout: кабинет вне [locale], только на русском и без next-intl.
// Сайт ([locale]) и кабинет не делят <html>, переход между ними — полная загрузка страницы.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export const metadata: Metadata = {
  title: { template: '%s · Кабинет', default: 'Кабинет' },
  robots: { index: false, follow: false },
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Nonce выдаёт proxy.ts; чтение заголовка делает кабинет динамическим, что и нужно: nonce на каждый запрос.
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html lang="ru" className={fontVariables} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content={THEME_BG.dark} />
        <meta name="color-scheme" content="dark light" />
        <ThemeScript nonce={nonce} />
      </head>
      <body>{children}</body>
    </html>
  )
}
