import { isMediaCover } from '@/lib/works'

// Обложка в кабинете: загруженный файл, локальный просмотр до сохранения или рисунок-заглушка из токенов.
const ART: Record<string, string> = { site: 'cov-1', chat: 'cov-2', app: 'cov-3', panel: 'cov-4' }

export function Cover({ cover, preview }: { cover: string; preview?: string | null }) {
  const src = preview ?? (isMediaCover(cover) ? cover : null)
  // eslint-disable-next-line @next/next/no-img-element -- локальный blob: или наш /media, оптимизатор не нужен
  if (src) return <img src={src} alt="" />
  return <div className={`cov ${ART[cover.split('-')[0]] ?? 'cov-1'}`} />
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
