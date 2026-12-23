import type { Track } from '@/lib/music/types'
import { artNumber, drawnCover } from './art'
import type { PlayerSource } from './engine'

// Картинка трека или рисованная обложка. Без трека пустой квадрат.
export function Cover({ track, source, className = '', id }: { track?: Track; source: PlayerSource; className?: string; id?: string }) {
  const src = track && source.coverUrl(track)
  const cls = `pl-cover ${className}`
  if (src)
    return (
      <span className={cls} data-cover={id}>
        {/* eslint-disable-next-line @next/next/no-img-element -- приватная обложка со своего origin, оптимизатор не нужен */}
        <img src={src} alt="" loading="lazy" decoding="async" draggable={false} />
      </span>
    )
  return <span className={cls} data-cover={id} dangerouslySetInnerHTML={{ __html: track ? drawnCover(artNumber(track.id)) : '' }} />
}
