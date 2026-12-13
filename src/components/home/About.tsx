import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { Phrases } from './Phrases'

// Обо мне: заголовок и фразы слева, справа карточка-терминал $ whoami со ссылкой на резюме.
export async function About() {
  const t = await getTranslations('home')
  const whoami = t.raw('whoami') as [string, string][]
  return (
    <section className="sec about" data-section="about" id="about" data-scene-anchor="about">
      <div className="wrap me">
        <div className="me-head">
          <p className="label">{t('meLabel')}</p>
          <h2>{t.rich('meH', { hl: (c) => <em className="hl">{c}</em> })}</h2>
        </div>
        <Phrases lines={t.raw('me') as string[]} />
        <aside className="whoami" aria-label="whoami">
          <span className="pv-bar" aria-hidden="true"><i /><i /><i /></span>
          <dl>
            {whoami.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <Link className="link mono-link" href="/resume" data-resume-link="">{t('resumeLink')}</Link>
        </aside>
      </div>
    </section>
  )
}
