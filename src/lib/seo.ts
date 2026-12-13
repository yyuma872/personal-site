import type { MetadataRoute } from 'next'
import { routing } from '@/i18n/routing'

type Locale = (typeof routing.locales)[number]

// Публичные страницы внутри [locale]. '' — главная.
export const PUBLIC_PATHS = ['', '/portfolio', '/resume', '/privacy'] as const
export type PublicPath = (typeof PUBLIC_PATHS)[number]

// Адрес сайта для sitemap, robots и metadataBase: NEXT_PUBLIC_SITE_URL, иначе домен продакшена Vercel, иначе localhost.
export function resolveSiteUrl(explicit: string | undefined, vercelProd: string | undefined): string {
  const url = explicit?.trim() || (vercelProd?.trim() ? `https://${vercelProd.trim()}` : 'http://localhost:3000')
  return url.replace(/\/+$/, '')
}

export const SITE_URL = resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL)

const languages = (path: string, base = '') =>
  Object.fromEntries(routing.locales.map((l) => [l, `${base}/${l}${path}`])) as Record<Locale, string>

// alternates для generateMetadata: относительные пути, metadataBase делает их абсолютными.
export function alternatesFor(locale: Locale, path: PublicPath) {
  return {
    canonical: `/${locale}${path}`,
    languages: { ...languages(path), 'x-default': `/${routing.defaultLocale}${path}` },
  }
}

export function sitemapEntries(base: string): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.flatMap((path) =>
    routing.locales.map((l) => ({
      url: `${base}/${l}${path}`,
      changeFrequency: 'monthly' as const,
      priority: path === '' ? 1 : 0.7,
      alternates: { languages: languages(path, base) },
    })),
  )
}
