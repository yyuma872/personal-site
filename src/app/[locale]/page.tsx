import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Hero } from '@/components/hero/Hero'
import { About } from '@/components/home/About'
import { Services } from '@/components/home/Services'
import { WorksTeaser } from '@/components/home/WorksTeaser'
import { OrderSection } from '@/components/home/OrderSection'
import '@/styles/home.css'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'home' })
  return { title: t('title') }
}

// Главная: hero → обо мне → собираю продукт → работы → заказ (design/mockups/01-home.html).
export default function Page() {
  return (
    <main id="main">
      <Hero />
      <About />
      <Services />
      <WorksTeaser />
      <OrderSection />
    </main>
  )
}
