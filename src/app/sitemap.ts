import type { MetadataRoute } from 'next'
import { SITE_URL, sitemapEntries } from '@/lib/seo'

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapEntries(SITE_URL)
}
