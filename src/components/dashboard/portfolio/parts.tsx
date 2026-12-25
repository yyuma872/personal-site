import type { Work } from '@/content/works'
import { withArt } from '@/components/portfolio/types'
import { isMediaCover } from '@/lib/works'
import { PixelCover } from './PixelCover'

export type Drawing = { art: string; seed: number }

// Рисунок, который работа получит на сайте: он зависит от типа и места среди видимых работ.
export function drawingOf(list: Work[], id: string, type: Work['type']): Drawing {
  const shown = list.filter((w) => w.showOnSite || w.id === id).map((w) => ({ id: w.id, type: w.id === id ? type : w.type }))
  if (!shown.some((w) => w.id === id)) shown.push({ id, type })
  const i = shown.findIndex((w) => w.id === id)
  return { art: withArt(shown)[i].art, seed: i + 1 }
}

// Обложка в кабинете: загруженный файл, локальный просмотр до сохранения или рисунок, как на сайте.
export function Cover({ cover, preview, drawing }: { cover: string; preview?: string | null; drawing: Drawing }) {
  const src = preview ?? (isMediaCover(cover) ? cover : null)
  // eslint-disable-next-line @next/next/no-img-element -- локальный blob: или наш /media, оптимизатор не нужен
  if (src) return <img src={src} alt="" />
  return <PixelCover {...drawing} />
}

export const host = (u?: string | null) => {
  try {
    return u ? new URL(u).host : ''
  } catch {
    return ''
  }
}

export function Grip() {
  return (
    <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true">
      {[3, 9, 15].map((y) => (
        <g key={y}>
          <circle cx="4" cy={y} r="1.5" fill="currentColor" />
          <circle cx="10" cy={y} r="1.5" fill="currentColor" />
        </g>
      ))}
    </svg>
  )
}

export function Arrow() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M4 10 10 4M5 4h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
