import type { ReactNode } from 'react'
import type { Metadata, Viewport } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import { ThemeScript } from '@/components/theme/ThemeScript'
import { THEME_BG } from '@/components/theme/theme'
import { MenuCapsule } from '@/components/shell/MenuCapsule'
import { Footer } from '@/components/shell/Footer'
import { OrderLinkProvider } from '@/components/shell/OrderLinkContext'
import { faviconUrl } from '@/lib/site-settings'
import { getFaviconId, getOrderLink } from '@/server/site-settings'
import { fontVariables } from '@/styles/fonts'
import { SITE_URL } from '@/lib/seo'
import '@/styles/tokens.css'
import '@/styles/globals.css'
import '@/styles/shell.css'

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }

// Абсолютные ссылки для canonical, hreflang и og:image. Страницы задают title, description и alternates сами.
// Свой favicon из настроек заменяет иконки из app/icon и app/apple-icon; без настройки остаётся монограмма.
export async function generateMetadata(): Promise<Metadata> {
  const favicon = await getFaviconId()
  return {
    metadataBase: new URL(SITE_URL),
    twitter: { card: 'summary_large_image' },
    ...(favicon && {
      icons: {
        icon: { url: faviconUrl(favicon, 64), type: 'image/png', sizes: '64x64' },
        apple: { url: faviconUrl(favicon, 180), sizes: '180x180' },
      },
    }),
  }
}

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
  const orderLink = await getOrderLink()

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
          <OrderLinkProvider link={orderLink}>
            <a className="btn btn-secondary btn-sm glass skip" href="#main">
              {t('skip')}
            </a>
            <MenuCapsule />
            {children}
            <Footer />
          </OrderLinkProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
