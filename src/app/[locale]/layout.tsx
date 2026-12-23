import type { ReactNode } from 'react'
import type { Metadata, Viewport } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import { SiteMenu } from '@/components/shell/SiteMenu'
import { OrderLinkProvider } from '@/components/shell/OrderLinkContext'
import { CookieNotice } from '@/components/shell/CookieNotice'
import { PageTransition } from '@/components/shell/PageTransition'
import { faviconUrl } from '@/lib/site-settings'
import { getFaviconId, getOrderLink } from '@/server/site-settings'
import { geologica, robotoFlex } from '@/styles/public-fonts'
import { SITE_URL } from '@/lib/seo'
import '@/styles/site.css'
import '@/styles/pub.css'
import '@/styles/menu.css'

// Публичная часть всегда тёмная: переключателя темы нет.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#050509', colorScheme: 'dark' }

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

// dynamicParams = false стоит на страницах, а не здесь: в layout он закрыл бы и работы, добавленные после сборки.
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
    // data-scroll-behavior: при переходах между страницами Next прокручивает сразу, хотя на главной прокрутка плавная.
    <html lang={locale} data-theme="dark" data-scroll-behavior="smooth" className={`${geologica.variable} ${robotoFlex.variable}`}>
      <body>
        <NextIntlClientProvider>
          <OrderLinkProvider link={orderLink}>
            <a className="skip" href="#main">
              {t('skip')}
            </a>
            <SiteMenu />
            {/* до children: страница читает, откуда пришли */}
            <PageTransition />
            {children}
            <CookieNotice />
          </OrderLinkProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
