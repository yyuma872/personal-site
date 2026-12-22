'use client'

import { useRef } from 'react'
import Link from 'next/link'
import type { PageKind } from '@/lib/kb'
import { IconDoc, IconDownload, IconFolder, IconGraph, IconTrash } from './icons'
import { TagRow } from './Tags'
import { usePopover } from './usePopover'

export const PAGE_EMOJI = ['📝', '📌', '💡', '🚀', '📚', '✅', '🎯', '🔧', '📅', '💬', '⭐', '🔒']

type Props = { id: string; kind: PageKind; title: string; icon: string | null; onIcon: (i: string | null) => void; onTitle: (t: string) => void; onEnter: () => void; onDelete: () => void }

// Шапка страницы и папки: иконка (выбор из 12 эмодзи), название, теги, строка «видите только вы», экспорт (у страницы) и удаление. Обложки нет.
export function PageHeader({ id, kind, title, icon, onIcon, onTitle, onEnter, onDelete }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const { open, setOpen, root } = usePopover()
  const folder = kind === 'folder'
  const Glyph = folder ? IconFolder : IconDoc
  const pick = (i: string | null) => {
    setOpen(false)
    onIcon(i)
  }
  return (
    <div className="kb-head">
      <div className="kb-icon-wrap" ref={root}>
        <button type="button" className="kb-icon is-plain" data-page-icon="" aria-haspopup="menu" aria-expanded={open} aria-label={folder ? 'Сменить иконку папки' : 'Сменить иконку страницы'} onClick={() => setOpen((o) => !o)}>
          {icon ? <span className="kb-emoji" aria-hidden="true">{icon}</span> : <Glyph size={28} />}
        </button>
        {open && (
          <div className="menu-pop icon-pop" role="menu" aria-label="Иконка" data-icon-picker="">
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
        aria-label={folder ? 'Название папки' : 'Название страницы'}
        data-page-title=""
        onChange={(e) => onTitle(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onEnter()
          }
        }}
      />
      <TagRow pageId={id} />
      <div className="kb-meta">
        <span>Видите только вы</span>
        <Link className="kb-del" href={`/dashboard/knowledge/graph?page=${id}`} data-page-graph="">
          <IconGraph size={15} />
          Граф
        </Link>
        {!folder && (
          <a className="kb-del" href={`/api/kb/${id}/markdown`} download data-page-export="">
            <IconDownload size={15} />
            Скачать .md
          </a>
        )}
        <button type="button" className="kb-del" data-page-delete="" onClick={onDelete}>
          <IconTrash size={15} />
          Удалить
        </button>
      </div>
    </div>
  )
}
