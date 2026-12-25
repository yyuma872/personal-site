import { getTranslations } from 'next-intl/server'
import { SiteFooter } from '@/components/shell/SiteFooter'
import { Link } from '@/i18n/navigation'
import { tgUsername } from '@/config/site'
import { getOrderLink } from '@/server/site-settings'
import { Stage } from './Stage'

type Props = { doc: 'policy' | 'policyStore' | 'terms' }

// Политика и соглашение: шапка с рисунком, оглавление и текст. Тексты — из docs/project/legal.
export async function DocPage({ doc }: Props) {
  const t = await getTranslations('docs')
  const sections = t.raw(`${doc}.sections`) as [string, string[]][]
  const terms = doc === 'terms'
  // Контакт для вопросов о данных тот же, что у кнопки «Написать в Telegram».
  const link = await getOrderLink()
  const contact = link?.kind === 'telegram' ? link.username : tgUsername
  return (
    <Stage kind="doc">
      <header className="dh">
        <div>
          <h1>{t(`${doc}.title`)}</h1>
          <p>{t(`${doc}.lead`)}</p>
          <p className="draft" data-draft="">
            {t(`${doc}.draft`)}
          </p>
        </div>
        <canvas className="fg" data-art={terms ? 'paper' : 'lock'} aria-hidden="true" />
      </header>
      <section className="dc">
        <nav className="toc" aria-label={t('toc')}>
          <div className="tabs" role="group" aria-label={t('tabsLabel')}>
            <Link href="/privacy" prefetch={false} aria-current={terms ? undefined : 'page'}>
              {t('tabPolicy')}
            </Link>
            <Link href="/terms" prefetch={false} aria-current={terms ? 'page' : undefined}>
              {t('tabTerms')}
            </Link>
          </div>
          <details open>
            <summary>{t('toc')}</summary>
            <ol>
              {sections.map(([title], i) => (
                <li key={title}>
                  <button type="button" data-go={i}>
                    {title}
                  </button>
                </li>
              ))}
            </ol>
          </details>
        </nav>
        <article data-glass="0">
          {sections.map(([title, paragraphs], i) => (
            <section key={title} id={`d${i}`}>
              <h2>{title}</h2>
              {paragraphs.map((p) => (
                <p key={p}>{p.replace('{telegram}', contact)}</p>
              ))}
            </section>
          ))}
        </article>
      </section>
      <SiteFooter doc />
    </Stage>
  )
}
