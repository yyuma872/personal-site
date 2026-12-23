import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/page-metadata'
import { getTranslations } from 'next-intl/server'
import { OrderButton } from '@/components/shell/OrderButton'
import { resumePdf, STACK } from '@/content/resume'
import { Footer } from '@/components/shell/Footer'
import '@/styles/doc.css'
import '@/styles/resume.css'

type Props = { params: Promise<{ locale: string }> }

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(params, 'resume', '/resume')
}

function Section({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <section className="doc-grid cv-sec" data-cv={id} aria-labelledby={`cv-${id}`}>
      <h2 className="label" id={`cv-${id}`}>
        {label}
      </h2>
      <div className="body">{children}</div>
    </section>
  )
}

export default async function ResumePage({ params }: Props) {
  const { locale } = await params
  const pdf = resumePdf(locale)
  const t = await getTranslations('resume')
  const hl = { hl: (c: ReactNode) => <em className="hl">{c}</em> }
  const stub = <span className="stub" data-stub="">[{t('stub')}]</span>
  const facts = t.raw('facts') as [string, string][]
  const jobs = t.raw('jobs') as [string, string[], string][]
  const edu = t.raw('edu') as [string, string, string][]
  const certs = t.raw('certs') as [string, string][]
  const fileNote = t('fileNote')

  return (
    <>
      <main id="main" className="doc-main wrap">
        <div className="cv-run" aria-hidden="true">
          <span>
            <b>{t('run')}</b> · pdf
          </span>
        </div>
        <header className="doc-grid cv-head">
          <h1>{t.rich('h1', hl)}</h1>
          <p className="lead">{t('lead')}</p>
          <div className="cv-file">
            <div className="file-row">
              <span className="file-ic" aria-hidden="true">PDF</span>
              <span>
                <span className="file-name" data-pdf-name="">{pdf.file}</span>
                <br />
                <span className="file-meta" data-pdf-lang="">{t('fileMeta')}</span>
              </span>
            </div>
            {fileNote && <p className="small">{fileNote}</p>}
            <a className="btn btn-primary" href={pdf.href} download={pdf.file} data-pdf="" type="application/pdf">
              {t('pdf')}
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 2.5v9M4 8l4 4 4-4M3 14h10" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          </div>
          <p className="stub-note" data-stub-note="">{t('stubNote')}</p>
        </header>

        <Section id="about" label={t('sAbout')}>
          <p className="summary">{t('summary')}</p>
          <dl className="facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="exp" label={t('sExp')}>
          <div className="jobs">
            {jobs.map(([title, items, tags]) => (
              <article key={title} className="job" data-job="">
                <h3>{title}{stub}</h3>
                <span className="when">{t('when')}</span>
                <span className="role">{t('role')}</span>
                <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>
                <span className="tags">{tags}</span>
              </article>
            ))}
          </div>
        </Section>

        <Section id="stack" label={t('sStack')}>
          <div className="stack-term" data-stack="">
            <div className="stack-bar" aria-hidden="true">
              <i></i><i></i><i></i>
              <span>{t('stackTitle')}</span>
            </div>
            {STACK.map(([k, items]) => (
              <div key={k} className="stack-row">
                <span className="k">$ {k}</span>
                <ul className="chips">{items.map((x) => <li key={x} className="chip">{x}</li>)}</ul>
              </div>
            ))}
          </div>
        </Section>

        <Section id="edu" label={t('sEdu')}>
          <div className="lines">
            {edu.map(([a, d, s]) => (
              <div key={a} className="line" data-edu="">
                <span className="t">{a}{stub}</span>
                <span className="d">{d}</span>
                <span className="s">{s}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section id="certs" label={t('sCert')}>
          <div className="lines">
            {certs.map(([a, d]) => (
              <div key={a} className="line" data-cert="">
                <span className="t">{a}</span>
                <span className="d">{d}</span>
              </div>
            ))}
          </div>
          <p className="small">{t('certNote')}</p>
        </Section>

        <section className="doc-grid cv-cta" data-section="cta" aria-labelledby="cv-cta">
          <p className="label">{t('ctaLabel')}</p>
          <h2 id="cv-cta">{t.rich('ctaH', hl)}</h2>
          <div className="act">
            <p>{t('ctaLead')}</p>
            <OrderButton label={t('write')} />
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
