import { TYPE_LABEL, type WorkType } from '@/lib/works'
import { Arrow, Cover, host, type Drawing } from './parts'

export type CardData = { title: string; summary: string; type: WorkType; year: number | null; link: string; showOnSite: boolean; cover: string; coverPreview?: string | null; drawing: Drawing }

// Карточка в стиле публичного портфолио: обложка, тип, название шрифтом сайта, описание, ссылка.
export function SiteCard({ w }: { w: CardData }) {
  return (
    <article className="site-card">
      <div className="sc-cover">
        <Cover cover={w.cover} preview={w.coverPreview} drawing={w.drawing} />
      </div>
      <div className="sc-body">
        {!w.showOnSite && <span className="sc-hidden">Скрыта на сайте</span>}
        <span className="label">
          {TYPE_LABEL[w.type]}
          {w.year ? ` · ${w.year}` : ''}
        </span>
        <h3 className="sc-title">{w.title || 'Название работы'}</h3>
        <p className="sc-desc">{w.summary || 'Пара предложений о задаче и результате.'}</p>
        {host(w.link) && (
          <span className="sc-link">
            {host(w.link)} <Arrow />
          </span>
        )}
      </div>
    </article>
  )
}
