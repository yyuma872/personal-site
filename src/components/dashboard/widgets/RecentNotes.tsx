import Link from 'next/link'
import { Arrow, WidgetHead } from './parts'

// Заметки появятся в этапе базы знаний.
export function RecentNotes() {
  return (
    <>
      <WidgetHead id="recentNotes">
        <Link className="w-more" href="/dashboard/knowledge">
          База знаний <Arrow />
        </Link>
      </WidgetHead>
      <div className="w-empty">
        <b>Заметок пока нет</b>
        <span className="small">Появятся в этапе базы знаний</span>
      </div>
    </>
  )
}
