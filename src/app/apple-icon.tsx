import { ImageResponse } from 'next/og'
import { MONOGRAM } from '@/config/site'
import { OG, ogFonts } from '@/lib/og'

export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

// Иконка для экрана «Домой» на iOS: белая монограмма над синей планетой. Углы скругляет сама система.
export default async function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', background: OG.night, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: -110, top: 122, width: 400, height: 400, borderRadius: 200, background: OG.blue, borderTop: `3px solid ${OG.white}`, display: 'flex' }} />
        <div style={{ display: 'flex', color: OG.white, fontFamily: 'Geologica', fontWeight: 600, fontSize: 80, letterSpacing: '-0.04em', marginTop: -16 }}>{MONOGRAM}</div>
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  )
}
