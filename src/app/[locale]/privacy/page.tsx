import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/page-metadata'
import { getTranslations } from 'next-intl/server'
import { PrivacyToc } from '@/components/doc/PrivacyToc'
import { Footer } from '@/components/shell/Footer'
import '@/styles/doc.css'
import '@/styles/privacy.css'

type Props = { params: Promise<{ locale: string }> }

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(params, 'privacy', '/privacy')
}

export default async function PrivacyPage() {
  const t = await getTranslations('privacy')
  const sections = t.raw('sections') as [string, string[]][]
  return (
    <>
      <main id="main" className="doc-main wrap">
        <header className="pv-head">
          <span className="label">{t('label')}</span>
          <h1>{t.rich('h1', { hl: (c) => <em className="hl">{c}</em> })}</h1>
          <p className="draft" data-draft="">
            {t('draft')}
          </p>
          <p className="lead">{t('lead')}</p>
        </header>
        <div className="doc-grid pv-body">
          <PrivacyToc titles={sections.map(([h]) => h)} label={t('toc')} />
          <article className="pv-article">
            {sections.map(([h, ps], i) => (
              <section key={i} id={`p-${i + 1}`} aria-labelledby={`h-${i + 1}`}>
                <h2 id={`h-${i + 1}`}>
                  <span className="n">{String(i + 1).padStart(2, '0')}</span>
                  {h}
                </h2>
                {ps.map((p, k) => (
                  <p key={k}>{p}</p>
                ))}
              </section>
            ))}
          </article>
        </div>
      </main>
      <Footer />
    </>
  )
}
