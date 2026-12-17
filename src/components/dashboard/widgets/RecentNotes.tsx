import Link from 'next/link'
import { fmtDate } from '@/lib/documents'
import { IconDoc } from '@/components/dashboard/knowledge/icons'
import { Arrow, WidgetHead } from './parts'

export type NoteItem = { id: string; title: string; icon: string | null; updatedAt: string }

export function RecentNotes({ notes }: { notes: NoteItem[] }) {
  return (
    <>
      <WidgetHead id="recentNotes">
        <Link className="w-more" href="/dashboard/knowledge">
          База знаний <Arrow />
        </Link>
      </WidgetHead>
      {notes.length ? (
        <ul className="w-list" data-recent-notes="">
          {notes.map((n) => (
            <li key={n.id}>
              <Link className="w-row" href={`/dashboard/knowledge/${n.id}`}>
                <span className="ft" aria-hidden="true" style={n.icon ? { fontSize: '1.125rem' } : undefined}>
                  {n.icon ?? <IconDoc size={18} />}
                </span>
                <span>
                  <span className="t">{n.title}</span>
                  <span className="m">{fmtDate(n.updatedAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="w-empty">
          <b>Заметок пока нет</b>
          <span className="small">
            Создайте первую в <Link href="/dashboard/knowledge">базе знаний</Link>
          </span>
        </div>
      )}
    </>
  )
}
