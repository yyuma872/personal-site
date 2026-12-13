import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { ThemeSwitch } from '@/components/theme/ThemeSwitch'
import { OrderButton } from '@/components/shell/OrderButton'
import { CtaWord, Hero } from '@/components/hero/Hero'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'home' })
  return { title: t('title') }
}

// Временная главная: hero готов (задача 4), секции после него — заглушки с якорями сцены частиц, их заменит задача 5.
// Блок заказа внизу нужен тесту «капсула уступает CTA» (tests/e2e/shell.spec.ts).
export default async function Page() {
  const t = await getTranslations('home')
  const stub = { minHeight: '110svh', paddingBlock: '20svh 10svh', display: 'grid', alignContent: 'start', justifyItems: 'start', gap: 24 } as const
  return (
    <main id="main">
      <Hero />
      <section className="wrap lift" id="about" data-scene-anchor="about" style={stub}>
        <p className="label">{t('meLabel')}</p>
        <h2>{t.rich('meH', { hl: (chunks) => <em className="hl">{chunks}</em> })}</h2>
        <ThemeSwitch />
      </section>
      <section className="wrap lift" id="build" style={stub}>
        <p className="label">{t('buildLabel')}</p>
        <h2>{t.rich('buildH', { hl: (chunks) => <em className="hl">{chunks}</em> })}</h2>
      </section>
      <section className="wrap lift" id="works" data-scene-anchor="works" style={stub}>
        <p className="label">{t('worksLabel')}</p>
        <h2>{t.rich('worksH', { hl: (chunks) => <em className="hl">{chunks}</em> })}</h2>
      </section>
      <section data-section="cta" id="order" data-scene-anchor="order" className="wrap lift" style={{ minHeight: '100svh', paddingBlock: '18svh 64px', display: 'grid', justifyItems: 'center', alignContent: 'start', textAlign: 'center', gap: 24 }}>
        <p className="label">{t('ctaLabel')}</p>
        <h2>{t.rich('ctaH', { hl: (chunks) => <em className="hl">{chunks}</em> })}</h2>
        <p className="lead">{t('ctaLead')}</p>
        <OrderButton label={t('write')} className="mono" />
        <CtaWord />
      </section>
    </main>
  )
}
