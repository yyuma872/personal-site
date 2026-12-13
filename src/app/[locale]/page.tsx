import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { ThemeSwitch } from '@/components/theme/ThemeSwitch'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'home' })
  return { title: t('title') }
}

// Временная страница: главная собирается в следующих задачах.
export default async function Page() {
  const t = await getTranslations('home')
  return (
    <main className="wrap">
      <h1 className="display">DEPLOY</h1>
      <p className="mono">{t('tag')}</p>
      <p className="lead">{t('h1Sr')}</p>
      <h2>{t.rich('meH', { hl: (chunks) => <em className="hl">{chunks}</em> })}</h2>
      <ThemeSwitch />
    </main>
  )
}
