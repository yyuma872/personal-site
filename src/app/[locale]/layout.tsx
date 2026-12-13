import type { ReactNode } from 'react'
import type { Viewport } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import { ThemeScript } from '@/components/theme/ThemeScript'
import { THEME_BG } from '@/components/theme/theme'
import { fontVariables } from '@/styles/fonts'
import '@/styles/tokens.css'
import '@/styles/globals.css'

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }

// Только известные локали: /de и прочее дают 404 без рендера.
export const dynamicParams = false

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

type Props = { children: ReactNode; params: Promise<{ locale: string }> }

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  const t = await getTranslations('common')
  // Временная кнопка заказа: в задаче 3 её заменит OrderButton.
  const orderHref = `https://t.me/${process.env.NEXT_PUBLIC_TG_USERNAME ?? ''}?text=${encodeURIComponent(t('orderText'))}`

  return (
    // data-theme ставит inline-скрипт до гидрации, поэтому расхождение атрибутов <html> ожидаемо.
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content={THEME_BG.dark} />
        <meta name="color-scheme" content="dark light" />
        <ThemeScript />
      </head>
      <body>
        <NextIntlClientProvider>
          {children}
          <div className="wrap">
            <a data-order="" className="btn btn-primary" href={orderHref} target="_blank" rel="noopener">
              {t('order')}
            </a>
          </div>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
