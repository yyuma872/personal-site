import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { OrderButton } from '@/components/shell/OrderButton'
import { WorksGrid } from '@/components/portfolio/WorksGrid'
import type { ShownWork } from '@/components/portfolio/types'
import { getWorks, type Locale } from '@/content/works'
import '@/styles/doc.css'
import '@/styles/portfolio.css'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'portfolio' })
  return { title: t('title') }
}

export default async function PortfolioPage() {
  const t = await getTranslations('portfolio')
  const common = await getTranslations('common')
  const locale = (await getLocale()) as Locale
  const hl = { hl: (c: ReactNode) => <em className="hl">{c}</em> }
  // Тип «panel» (кабинет) в публичное портфолио не входит: у него нет подписей в сообщениях.
  const works: ShownWork[] = getWorks(locale)
    .filter((w): w is typeof w & { type: ShownWork['type'] } => w.type !== 'panel')
    .map((w) => ({ id: w.id, type: w.type, cover: w.cover, year: w.year, stack: w.stack, link: w.link, title: w.title[locale], summary: w.summary[locale] }))

  return (
    <main id="main" className="doc-main wrap" data-page="portfolio">
      <header className="doc-grid pf-head">
        <p className="label">{t('label')}</p>
        <h1>{t.rich('h1', hl)}</h1>
        <p className="lead">{t('lead')}</p>
      </header>
      <WorksGrid works={works} />
      <section className="pf-cta" aria-labelledby="pf-cta">
        <p className="label">{t('ctaLabel')}</p>
        <h2 id="pf-cta">{t.rich('ctaH', hl)}</h2>
        <p className="lead">{t('ctaLead')}</p>
        <OrderButton label={common('orderTg')} />
      </section>
    </main>
  )
}
