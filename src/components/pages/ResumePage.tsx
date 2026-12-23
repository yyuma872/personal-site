import { getTranslations } from 'next-intl/server'
import { ORBIT, resumePdf } from '@/content/resume'
import { Link } from '@/i18n/navigation'
import { Fin } from './Fin'
import { Stage } from './Stage'

export async function ResumePage({ locale }: { locale: string }) {
  const t = await getTranslations('resume')
  const facts = t.raw('facts') as [string, string][]
  const jobs = t.raw('jobs') as [string, string, string[], string][]
  const certs = t.raw('certs') as [string, string][]
  const pdf = resumePdf(locale)
  return (
    <Stage kind="resume">
      <header className="cvh">
        <div className="cvt">
          <h1>{t('h1')}</h1>
          <p>{t('lead')}</p>
          <div className="row">
            <a className="lbtn inv" href={pdf.href} download={pdf.file} type="application/pdf" data-pdf="">
              {t('pdf')}
            </a>
            <Link className="lbtn line" href="/#ask" prefetch={false}>
              {t('ask')}
            </Link>
          </div>
        </div>
        <div className="sys" role="img" aria-label={`${t('stackLabel')}: ${ORBIT.flatMap((o) => o.items).join(', ')}`} data-stack="">
          <canvas className="ring" />
          <canvas className="dn ball" data-ball="" />
          {ORBIT.map((orbit) =>
            orbit.items.map((name) => (
              <b key={name} data-r={orbit.radius}>
                {name}
              </b>
            )),
          )}
        </div>
      </header>
      <section className="cvb">
        <dl className="facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <h2 className="big">{t('exp')}</h2>
        <div className="deck">
          {jobs.map(([title, art, lines, stack], i) => (
            <article key={title} className="job" data-job="" data-glass={i % 2} style={{ '--i': i } as React.CSSProperties}>
              <div>
                <h3>{title}</h3>
                {lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <span>{stack}</span>
              </div>
              <canvas className="fg" data-art={art} aria-hidden="true" />
            </article>
          ))}
        </div>
        <div className="two2">
          <div>
            <h2>{t('certsTitle')}</h2>
            <ul>
              {certs.map(([name, date]) => (
                <li key={name} data-cert="">
                  {name}
                  <span>{date}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <Fin title={t('finH')} text={t('finP')} />
    </Stage>
  )
}
