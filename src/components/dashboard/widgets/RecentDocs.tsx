import Link from 'next/link'
import { EXT_LABEL, fmtDate, fmtSize, type DocItem } from '@/lib/documents'
import type { WidgetSize } from '@/lib/dashboard/layout'
import { Arrow, BigCount, WidgetHead } from './parts'

export function RecentDocs({ docs, total, size }: { docs: DocItem[]; total: number; size: WidgetSize }) {
  if (size === 'S') return <BigCount id="recentDocs" n={total} caption="файлов зашифровано" href="/dashboard/documents" />
  return (
    <>
      <WidgetHead id="recentDocs" size={size}>
        <Link className="w-more" href="/dashboard/documents">
          Все документы <Arrow />
        </Link>
      </WidgetHead>
      {size === 'L' && (
        <span className="w-lock">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <rect x="2" y="5.5" width="8" height="5.5" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          </svg>
          Хранятся зашифрованными
        </span>
      )}
      {docs.length ? (
        <ul className="w-list" data-recent-docs="">
          {docs.slice(0, size === 'L' ? 4 : 2).map((d) => (
            <li key={d.id}>
              <Link className="w-row" href="/dashboard/documents">
                <span className="ft" aria-hidden="true">
                  {EXT_LABEL[d.mime]}
                </span>
                <span>
                  <span className="t">{d.name}</span>
                  <span className="m">
                    {fmtSize(d.size)} · {fmtDate(d.createdAt)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="w-empty">
          <b>Документов пока нет</b>
          <span className="small">
            Они появятся в <Link href="/dashboard/documents">разделе «Документы»</Link>
          </span>
        </div>
      )}
    </>
  )
}
