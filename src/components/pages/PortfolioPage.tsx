import { getTranslations } from 'next-intl/server'
import type { Card } from '@/components/portfolio/shown'
import { filtersFor, MSG_KEY } from '@/components/portfolio/types'
import { Link } from '@/i18n/navigation'
import { Cover } from './Cover'
import { Fin } from './Fin'
import { Stage } from './Stage'

export async function PortfolioPage({ works }: { works: Card[] }) {
  const t = await getTranslations('portfolio')
  return (
    <Stage kind="portfolio">
      <header className="ph">
        <canvas className="dn" data-big="" aria-hidden="true" />
        <canvas className="fg big" data-art="landing" data-hero="" aria-hidden="true" />
        <h1>{t('h1')}</h1>
        <p>{t('lead')}</p>
      </header>
      <section className="works" aria-label={t('h1')}>
        {works.length ? (
          <>
            <div className="flt" role="group" aria-label={t('filterLabel')} data-filter="">
              <i aria-hidden="true" />
              {filtersFor(works.map((w) => w.type)).map((type) => (
                <button key={type} type="button" data-f={type === 'all' ? '' : type} aria-pressed={type === 'all'}>
                  {t(type === 'all' ? 'all' : MSG_KEY[type])}
                </button>
              ))}
            </div>
            <div className="wl">
              {works.map((work) => (
                <Link key={work.id} className="wc" data-project="" data-type={work.type} data-id={work.id} href={`/portfolio/${work.id}`} prefetch={false}>
                  <div className="wi" data-glass="0">
                    <Cover work={work} />
                    <div className="wt">
                      <h2>{work.title}</h2>
                      <p>{work.summary}</p>
                      <span>{t(`typeOne.${MSG_KEY[work.type]}`)}</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </>
        ) : (
          <p className="empty">{t('empty')}</p>
        )}
      </section>
      <Fin title={t('finH')} text={t('finP')} />
    </Stage>
  )
}
