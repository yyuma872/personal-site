import { ImageResponse } from 'next/og'
import { MONOGRAM } from '@/config/site'
import { OG, ogFonts } from '@/lib/og'

export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

// Иконка для экрана «Домой» на iOS: монограмма лаймом на тёмном фоне. Углы скругляет сама система.
export default async function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: OG.bg,
          color: OG.lime,
          fontFamily: 'Unbounded',
          fontSize: 72,
          letterSpacing: '-0.04em',
        }}
      >
        {MONOGRAM}
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  )
}
