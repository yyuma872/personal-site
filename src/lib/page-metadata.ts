import type { Metadata } from 'next'
import { hasLocale } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import { BRAND } from '@/config/site'
import { alternatesFor, type PublicPath } from './seo'

const OG_LOCALE = { ru: 'ru_RU', en: 'en_US' } as const

// Метаданные публичной страницы: title и description из messages, hreflang ru/en/x-default, Open Graph.
// Картинку Open Graph рисует [locale]/opengraph-image.tsx. Ссылка на неё указана явно: openGraph вложенной страницы
// заменяет родительский целиком, и без images у /portfolio, /resume, /privacy og:image пропадает.
export async function pageMetadata(
  params: Promise<{ locale: string }>,
  namespace: 'home' | 'portfolio' | 'resume' | 'privacy',
  path: PublicPath,
): Promise<Metadata> {
  const { locale: raw } = await params
  const locale = hasLocale(routing.locales, raw) ? raw : routing.defaultLocale
  const t = await getTranslations({ locale, namespace })
  const title = t('title')
  const description = t('description')
  return {
    title,
    description,
    alternates: alternatesFor(locale, path),
    openGraph: {
      type: 'website',
      siteName: BRAND,
      locale: OG_LOCALE[locale],
      url: `/${locale}${path}`,
      title,
      description,
      images: [{ url: `/${locale}/opengraph-image`, width: 1200, height: 630, alt: BRAND }],
    },
  }
}
