import Link from 'next/link'
import { Arrow, WidgetHead } from './parts'

export function RecentDocs() {
  return (
    <>
      <WidgetHead id="recentDocs">
        <Link className="w-more" href="/dashboard/documents">
          Все документы <Arrow />
        </Link>
      </WidgetHead>
      <span className="w-lock">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <rect x="2" y="5.5" width="8" height="5.5" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
        Хранятся зашифрованными
      </span>
      <div className="w-empty">
        <b>Документов пока нет</b>
        <span className="small">
          Они появятся в <Link href="/dashboard/documents">разделе «Документы»</Link>
        </span>
      </div>
    </>
  )
}
