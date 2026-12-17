'use client'

export const TAGS = ['идея', 'клиент', 'сделать'] as const
export type Tag = (typeof TAGS)[number]
export type SavedNote = {
  id: number
  text: string
  tag: Tag | null
  time: string
}

type Props = {
  text: string
  tag: Tag | null
  notes: SavedNote[]
  error: string | null
  onText: (v: string) => void
  onTag: (t: Tag | null) => void
}

export function NotePanel({ text, tag, notes, error, onText, onTag }: Props) {
  return (
    <section className="panel" role="tabpanel" aria-labelledby="tab-note">
      <h1 className="tg-h1">
        Быстрая <em className="hl">заметка</em>
      </h1>
      <p className="intro">Ляжет во «Входящие» базы знаний. Разобрать и перенести можно потом, в кабинете.</p>
      <div className="composer">
        <label className="label" htmlFor="note-text">
          Текст заметки
        </label>
        <textarea id="note-text" rows={5} maxLength={4000} value={text} placeholder="Мысль, ссылка или список дел" onChange={(e) => onText(e.target.value)} />
        <div className="chips" role="group" aria-label="Метки">
          {TAGS.map((t) => (
            <button key={t} type="button" className="chip" aria-pressed={tag === t} onClick={() => onTag(tag === t ? null : t)}>
              #{t}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {notes.length > 0 && (
        <div className="sec">
          <div className="sec-head">
            <h2 id="recent-h">Сохранено сейчас</h2>
            <span className="count">{notes.length}</span>
          </div>
          <ul className="cells" aria-labelledby="recent-h">
            {notes.map((n) => (
              <li key={n.id}>
                <div className="cell">
                  <span className="note-text">{n.text}</span>
                  <span className="meta">
                    {n.tag && <span className="tag">#{n.tag} · </span>}
                    {n.time}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
