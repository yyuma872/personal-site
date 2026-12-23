import { ImageResponse } from 'next/og'
import { getTranslations } from 'next-intl/server'
import { BRAND } from '@/config/site'
import { OG, ogFonts } from '@/lib/og'
import { routing } from '@/i18n/routing'

export const alt = BRAND
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// BRAND квадратиками 5×7, как слово на главной.
const GLYPHS: Record<string, string[]> = {
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
}
const CELL = 30

// Картинка для ссылок в соцсетях и мессенджерах: чёрное небо, DEPLOY из квадратиков и синяя планета.
export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'home' })
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', overflow: 'hidden', background: OG.night, color: OG.white, fontFamily: 'Geologica' }}>
        <div style={{ position: 'absolute', left: -900, top: 430, width: 3000, height: 3000, borderRadius: 1500, background: OG.blue, border: `4px solid ${OG.white}`, boxShadow: `0 0 90px 30px ${OG.blue}`, display: 'flex' }} />
        <div style={{ display: 'flex', gap: CELL, marginTop: 120 }}>
          {[...BRAND].map((letter, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column' }}>
              {(GLYPHS[letter] ?? []).map((row, y) => (
                <div key={y} style={{ display: 'flex' }}>
                  {[...row].map((on, x) => (
                    <div key={x} style={{ width: CELL, height: CELL, display: 'flex' }}>
                      {on === '1' && <div style={{ width: CELL - 5, height: CELL - 5, background: OG.white, display: 'flex' }} />}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', marginTop: 180, padding: '0 90px', textAlign: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 600, lineHeight: 1.25 }}>{t('sum')}</div>
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  )
}

// Картинка на каждую локаль собирается при сборке, а не на запрос.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}
