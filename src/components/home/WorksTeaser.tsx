import { getLocale, getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { getWorks, type Locale } from '@/content/works'

const TEASER_SIZE = 3

// Тизер портфолио: три работы строками, у этой секции облако частиц гаснет.
export async function WorksTeaser() {
  const t = await getTranslations('home')
  const locale = (await getLocale()) as Locale
  const works = (await getWorks(locale)).slice(0, TEASER_SIZE)
  return (
    <section className="sec works" data-section="portfolio-teaser" id="works" data-scene-anchor="works">
      <div className="wrap">
        <div className="works-head">
          <div>
            <p className="label">{t('worksLabel')}</p>
            <h2>{t.rich('worksH', { hl: (c) => <em className="hl">{c}</em> })}</h2>
          </div>
          <Link className="link mono-link" href="/portfolio" data-portfolio-all="">{t('allWork')}</Link>
        </div>
        <div className="rows">
          {works.map((w, i) => (
            <Link key={w.id} className="row" href={`/portfolio#${w.id}`}>
              <span className="n">[0{i + 1}]</span>
              <span className="t"><span>{w.title[locale]}</span></span>
              <span className="s">{w.stack.join(' · ').toLowerCase()}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
