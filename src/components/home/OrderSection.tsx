import { getTranslations } from 'next-intl/server'
import { OrderButton } from '@/components/shell/OrderButton'
import { CtaWord } from '@/components/hero/Hero'

// Заказ: кнопка в Telegram с готовым текстом, под ней частицы снова собираются в DEPLOY.
export async function OrderSection() {
  const t = await getTranslations('home')
  return (
    <section className="sec cta" data-section="cta" id="order" data-scene-anchor="order">
      <div className="wrap">
        <p className="label">{t('ctaLabel')}</p>
        <h2>{t.rich('ctaH', { hl: (c) => <em className="hl">{c}</em> })}</h2>
        <p className="lead">{t('ctaLead')}</p>
        <OrderButton label={t('write')} />
        <CtaWord />
      </div>
    </section>
  )
}
