import { getTranslations } from 'next-intl/server'
import { BRAND } from '@/config/site'
import { Scene } from './Scene'
import { Horizon } from './Horizon'
import { Satellites } from './Satellites'
import '@/styles/hero.css'

// Первый экран: wordmark DEPLOY из частиц, горизонт, спутники. Макет: design/mockups/01-home.html (утверждён).
// Сервер рендерит текстовый DEPLOY: он виден до загрузки частиц и без WebGL; размер шрифта задан в CSS (cqi), без подгонки скриптом.
export async function Hero() {
  const t = await getTranslations('home')
  return (
    <section className="hero" data-section="hero" id="top">
      <Scene />
      <div className="wrap wm-box" data-enter="">
        <span className="code-tag" aria-hidden="true"><i />{t('tag')}</span>
        <div className="wm-fit">
          <h1 className="wm">
            <span data-brand="" aria-label={BRAND}><span className="wm-line" aria-hidden="true">{BRAND}</span></span>
            <span className="sr-only">. {t('h1Sr')}</span>
          </h1>
        </div>
        <Horizon />
      </div>
      <div className="hero-gap" aria-hidden="true" />
      <Satellites />
    </section>
  )
}

// Второе место слова: у блока заказа частицы снова собираются в DEPLOY. Без WebGL здесь виден текст.
export function CtaWord() {
  return (
    <div className="wm-fit">
      <div className="wm cta-wm" data-cta-word="" aria-hidden="true"><span className="wm-line">{BRAND}</span></div>
    </div>
  )
}
