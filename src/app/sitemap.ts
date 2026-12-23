import type { MetadataRoute } from 'next'
import { getWorks } from '@/content/works'
import { SITE_URL, sitemapEntries } from '@/lib/seo'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const works = await getWorks('ru')
  return sitemapEntries(SITE_URL, works.map((w) => `/portfolio/${w.id}` as const))
}
