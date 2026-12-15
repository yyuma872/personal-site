'use client'

import { useRef } from 'react'
import { IconDoc, IconTrash } from './icons'

// Шапка страницы: иконка, название, строка «видите только вы» и удаление. Обложка и смена иконки не входят в этап.
export function PageHeader({ title, onTitle, onEnter, onDelete }: { title: string; onTitle: (t: string) => void; onEnter: () => void; onDelete: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  return (
    <div className="kb-head">
      <div className="kb-icon is-plain" data-page-icon="" aria-hidden="true">
        <IconDoc size={28} />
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
        <button type="button" className="kb-del" data-page-delete="" onClick={onDelete}>
          <IconTrash size={15} />
          Удалить
        </button>
      </div>
    </div>
  )
}
