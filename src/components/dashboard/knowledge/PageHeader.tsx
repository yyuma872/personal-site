'use client'

import { useRef } from 'react'
import { IconDoc, IconDownload, IconTrash } from './icons'
import { usePopover } from './usePopover'

export const PAGE_EMOJI = ['📝', '📌', '💡', '🚀', '📚', '✅', '🎯', '🔧', '📅', '💬', '⭐', '🔒']

type Props = { id: string; title: string; icon: string | null; onIcon: (i: string | null) => void; onTitle: (t: string) => void; onEnter: () => void; onDelete: () => void }

// Шапка страницы: иконка (выбор из 12 эмодзи), название, строка «видите только вы», экспорт и удаление. Обложки нет.
export function PageHeader({ id, title, icon, onIcon, onTitle, onEnter, onDelete }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const { open, setOpen, root } = usePopover()
  const pick = (i: string | null) => {
    setOpen(false)
    onIcon(i)
  }
  return (
    <div className="kb-head">
      <div className="kb-icon-wrap" ref={root}>
        <button type="button" className="kb-icon is-plain" data-page-icon="" aria-haspopup="menu" aria-expanded={open} aria-label="Сменить иконку страницы" onClick={() => setOpen((o) => !o)}>
          {icon ? <span className="kb-emoji" aria-hidden="true">{icon}</span> : <IconDoc size={28} />}
        </button>
        {open && (
          <div className="menu-pop icon-pop" role="menu" aria-label="Иконка страницы" data-icon-picker="">
            <div className="emoji-grid">
              {PAGE_EMOJI.map((e) => (
                <button key={e} type="button" role="menuitem" aria-label={`Иконка ${e}`} aria-current={e === icon ? 'true' : undefined} onClick={() => pick(e)}>
                  {e}
                </button>
              ))}
            </div>
            <button type="button" role="menuitem" className="no-icon" disabled={!icon} onClick={() => pick(null)}>
              Без иконки
            </button>
          </div>
        )}
      </div>
      <textarea
        ref={ref}
        className="kb-title"
        rows={1}
        value={title}
        maxLength={200}
        placeholder="Без названия"
        aria-label="Название страницы"
        data-page-title=""
        onChange={(e) => onTitle(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onEnter()
          }
        }}
      />
      <div className="kb-meta">
        <span>Видите только вы</span>
        <a className="kb-del" href={`/api/kb/${id}/markdown`} download data-page-export="">
          <IconDownload size={15} />
          Скачать .md
        </a>
        <button type="button" className="kb-del" data-page-delete="" onClick={onDelete}>
          <IconTrash size={15} />
          Удалить
        </button>
      </div>
    </div>
  )
}
