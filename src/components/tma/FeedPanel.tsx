'use client'
import { Bell } from './icons'

export type FeedItem = {
  id: string
  kind: string
  text: string
  createdAt: string
  read: boolean
}

const KIND_LABEL: Record<string, string> = { daily: 'Сводка за день' }
const TZ = 'Asia/Almaty'
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d)
const time = (d: Date) =>
  new Intl.DateTimeFormat('ru-RU', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d)

function dayLabel(d: Date, now: Date): string {
  if (dayKey(d) === dayKey(now)) return 'Сегодня'
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86_400_000))) return 'Вчера'
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: TZ,
    day: 'numeric',
    month: 'long',
  }).format(d)
}

type Props = {
  items: FeedItem[] | null
  error: string | null
  hasMore: boolean
  onMore: () => void
  onRead: (ids: string[]) => void
}

export function FeedPanel({ items, error, hasMore, onMore, onRead }: Props) {
  const unread = items?.filter((i) => !i.read) ?? []
  const now = new Date()
  const groups: { label: string; rows: FeedItem[] }[] = []
  for (const it of items ?? []) {
    const label = dayLabel(new Date(it.createdAt), now)
    const last = groups[groups.length - 1]
    if (last?.label === label) last.rows.push(it)
    else groups.push({ label, rows: [it] })
  }
  return (
    <section className="panel" role="tabpanel" aria-labelledby="tab-feed">
      <div className="feed-top">
        <h1 className="tg-h1">
          Что <em className="hl">нового</em>
        </h1>
        <button type="button" className="text-btn" disabled={unread.length === 0} onClick={() => onRead(unread.map((i) => i.id))}>
          Прочитать все
        </button>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {items === null && !error && (
        <div data-skeleton aria-hidden="true" style={{ marginTop: 26 }}>
          <span className="bone" style={{ height: 72, borderRadius: 22 }} />
        </div>
      )}
      {items?.length === 0 && <p className="empty">Пока тихо. Сводки и сообщения бота появятся здесь.</p>}
      {groups.map((g) => (
        <div key={g.label}>
          <h2 className="day">{g.label}</h2>
          <ul className="cells">
            {g.rows.map((it) => (
              <li key={it.id}>
                <button type="button" className="notif" onClick={() => !it.read && onRead([it.id])}>
                  <span className="n-ico">
                    <Bell />
                  </span>
                  <span>
                    <span className="n-title">{KIND_LABEL[it.kind] ?? 'Уведомление'}</span>
                    <span className="n-text" style={{ display: 'block' }}>
                      {it.text}
                    </span>
                  </span>
                  <span className="n-side">
                    <span className="meta">{time(new Date(it.createdAt))}</span>
                    {!it.read && <span className="dot" role="img" aria-label="не прочитано" />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {hasMore && (
        <button type="button" className="text-btn more" onClick={onMore}>
          Показать ещё
        </button>
      )}
    </section>
  )
}
