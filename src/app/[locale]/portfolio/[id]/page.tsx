import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { WorkPage } from '@/components/pages/WorkPage'
import { shownWorks } from '@/components/portfolio/shown'
import { BRAND } from '@/config/site'
import { getWorks, type Locale } from '@/content/works'
import { localeOf, metadataFor } from '@/lib/page-metadata'

type Props = { params: Promise<{ locale: string; id: string }> }

// Без кэша страниц: иначе каждый выдуманный адрес /portfolio/… ложится файлом на диск, и его можно забить запросами
// (стресс-тест 2026-12-25: 225 МБ за 30 секунд). Список работ берётся из кэша данных, поэтому рендер дешёвый.
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, id } = await params
  const locale = localeOf(raw)
  const work = (await getWorks(locale)).find((w) => w.id === id)
  if (!work) return {}
  return metadataFor(locale, `/portfolio/${id}`, `${work.title[locale]} · ${BRAND}`, work.summary[locale])
}

export default async function Page({ params }: Props) {
  const { id } = await params
  const works = await shownWorks((await getLocale()) as Locale)
  const i = works.findIndex((w) => w.id === id)
  if (i < 0) notFound()
  return <WorkPage work={works[i]} next={works.length > 1 ? works[(i + 1) % works.length] : null} />
}
