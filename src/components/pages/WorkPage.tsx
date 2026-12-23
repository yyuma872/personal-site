import { getTranslations } from 'next-intl/server'
import type { Card } from '@/components/portfolio/shown'
import { MSG_KEY } from '@/components/portfolio/types'
import { Link } from '@/i18n/navigation'
import { isMediaCover } from '@/lib/works'
import { Cover } from './Cover'
import { Fin } from './Fin'
import { Stage } from './Stage'

const LONG_TITLE = 28

export async function WorkPage({ work, next }: { work: Card; next: Card | null }) {
  const t = await getTranslations('portfolio')
  const key = MSG_KEY[work.type]
  const [task, solution] = t.raw(`story.${key}`) as [string, string]
  return (
    <Stage kind="work">
      <header className="ph wk1" data-long={work.title.length > LONG_TITLE ? '' : undefined}>
        <canvas className="dn" data-big="" data-seed={work.seed} aria-hidden="true" />
        {isMediaCover(work.cover) ? (
          // eslint-disable-next-line @next/next/no-img-element -- отдаёт наш /media
          <img className="shot big" src={work.cover} alt={work.title} decoding="async" />
        ) : (
          <canvas className="fg big" data-art={work.art} aria-hidden="true" />
        )}
        <Link className="back" href="/portfolio" prefetch={false}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 12H5m6-6-6 6 6 6" />
          </svg>
          {t('h1')}
        </Link>
        <h1>{work.title}</h1>
        <p>{work.summary}</p>
      </header>
      <section className="story">
        <div className="pair">
          <article data-glass="0">
            <h2>{t('task')}</h2>
            <p>{task}</p>
          </article>
          <article data-glass="1">
            <h2>{t('solution')}</h2>
            <p>{solution}</p>
          </article>
        </div>
        <dl>
          <div>
            <dt>{t('type')}</dt>
            <dd>{t(`typeOne.${key}`)}</dd>
          </div>
          <div>
            <dt>{t('year')}</dt>
            <dd>{work.year}</dd>
          </div>
          {work.stack.length > 0 && (
            <div>
              <dt>{t('stack')}</dt>
              <dd>{work.stack.join(', ')}</dd>
            </div>
          )}
          {work.link && (
            <div>
              <dt>{t('link')}</dt>
              <dd>
                <a className="lnk" href={work.link} rel="noopener">
                  {work.link}
                </a>
              </dd>
            </div>
          )}
        </dl>
        <p className="note">{t('note')}</p>
        {next && (
          <Link className="next" data-glass="1" href={`/portfolio/${next.id}`} prefetch={false}>
            <div>
              <span>{t('next')}</span>
              <h2>{next.title}</h2>
            </div>
            <Cover work={next} />
          </Link>
        )}
      </section>
      <Fin title={t('finH')} text={t('finP')} />
    </Stage>
  )
}
