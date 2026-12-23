import type { Card } from '@/components/portfolio/shown'
import { isMediaCover } from '@/lib/works'

// Обложка работы: загруженная картинка или пиксельный рисунок на рельефе.
export function Cover({ work }: { work: Card }) {
  return (
    <div className="cov">
      {isMediaCover(work.cover) ? (
        // eslint-disable-next-line @next/next/no-img-element -- отдаёт наш /media, оптимизатор изображений не нужен
        <img src={work.cover} alt="" loading="lazy" decoding="async" />
      ) : (
        <>
          <canvas className="dn" data-seed={work.seed} aria-hidden="true" />
          <canvas className="fg" data-art={work.art} aria-hidden="true" />
        </>
      )}
    </div>
  )
}
