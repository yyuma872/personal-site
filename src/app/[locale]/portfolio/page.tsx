import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { PortfolioPage } from '@/components/pages/PortfolioPage'
import { shownWorks } from '@/components/portfolio/shown'
import type { Locale } from '@/content/works'
import { pageMetadata } from '@/lib/page-metadata'

type Props = { params: Promise<{ locale: string }> }

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(params, 'portfolio', '/portfolio')
}

export default async function Page() {
  return <PortfolioPage works={await shownWorks((await getLocale()) as Locale)} />
}
