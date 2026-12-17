import { ImageResponse } from 'next/og'
import { getTranslations } from 'next-intl/server'
import { BRAND } from '@/config/site'
import { OG, ogFonts } from '@/lib/og'
import { routing } from '@/i18n/routing'

export const alt = BRAND
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Картинка для ссылок в соцсетях и мессенджерах: тёмный фон, DEPLOY в Unbounded, лаймовый курсор и строка услуг.
export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'home' })
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: `radial-gradient(circle at 88% 112%, rgba(200,255,46,0.22), rgba(200,255,46,0) 46%), ${OG.bg}`,
          color: OG.ink,
          fontFamily: 'JetBrains Mono',
        }}
      >
        <div style={{ display: 'flex', fontSize: 26, color: OG.lime, letterSpacing: '0.02em' }}>{t('tag')}</div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <div style={{ fontFamily: 'Unbounded', fontSize: 196, lineHeight: 0.9, letterSpacing: -4 }}>{BRAND}</div>
          <div style={{ width: 30, height: 140, marginLeft: 28, marginBottom: 10, background: OG.lime, borderRadius: 4 }} />
        </div>
        <div style={{ display: 'flex', fontSize: 30, color: OG.ink2, maxWidth: 900 }}>{t('h1Sr')}</div>
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  )
}

// Картинка на каждую локаль собирается при сборке, а не на запрос.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}
