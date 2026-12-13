import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo'

// Закрытая панель (этап 2b) и API не индексируются.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/api'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
