import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { ThemeSwitch } from '@/components/theme/ThemeSwitch'
import { OrderButton } from '@/components/shell/OrderButton'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'home' })
  return { title: t('title') }
}

// Временная страница: главная собирается в задаче 5.
// Высокий экран и блок заказа внизу нужны тесту «капсула уступает CTA» (tests/e2e/shell.spec.ts).
export default async function Page() {
  const t = await getTranslations('home')
  return (
    <main id="main">
      <section className="wrap" style={{ minHeight: '150svh', paddingTop: 120, display: 'grid', alignContent: 'start', justifyItems: 'start', gap: 24 }}>
        <h1 className="display">DEPLOY</h1>
        <p className="mono">{t('tag')}</p>
        <p className="lead">{t('h1Sr')}</p>
        <h2>{t.rich('meH', { hl: (chunks) => <em className="hl">{chunks}</em> })}</h2>
        <ThemeSwitch />
      </section>
      <section data-section="cta" className="wrap" style={{ minHeight: '100svh', paddingBlock: '18svh 64px', display: 'grid', justifyItems: 'center', alignContent: 'start', textAlign: 'center', gap: 24 }}>
        <p className="label">{t('ctaLabel')}</p>
        <h2>{t.rich('ctaH', { hl: (chunks) => <em className="hl">{chunks}</em> })}</h2>
        <p className="lead">{t('ctaLead')}</p>
        <OrderButton label={t('write')} className="mono" />
      </section>
    </main>
  )
}
