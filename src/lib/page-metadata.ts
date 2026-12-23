import type { Metadata } from 'next'
import { hasLocale } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import { BRAND } from '@/config/site'
import { alternatesFor, type PublicPath } from './seo'

const OG_LOCALE = { ru: 'ru_RU', en: 'en_US' } as const
type Locale = (typeof routing.locales)[number]

// Метаданные публичной страницы: hreflang ru/en/x-default и Open Graph. Картинку Open Graph рисует
// [locale]/opengraph-image.tsx. Ссылка на неё указана явно: openGraph вложенной страницы заменяет родительский
// целиком, и без images у вложенных страниц og:image пропадает.
export function metadataFor(locale: Locale, path: PublicPath, title: string, description: string): Metadata {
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

export const localeOf = (raw: string): Locale => (hasLocale(routing.locales, raw) ? raw : routing.defaultLocale)

// title и description из messages.
export async function pageMetadata(
  params: Promise<{ locale: string }>,
  namespace: 'home' | 'portfolio' | 'resume' | 'docs.policy' | 'docs.policyStore' | 'docs.terms',
  path: PublicPath,
): Promise<Metadata> {
  const locale = localeOf((await params).locale)
  const t = await getTranslations({ locale, namespace })
  return metadataFor(locale, path, t('title'), t('description'))
}
