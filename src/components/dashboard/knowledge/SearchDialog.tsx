'use client'

import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { recentPages, searchPages } from '@/server/kb'
import type { PageKind } from '@/lib/kb'
import { IconSearch } from './icons'
import { DEFAULT_TITLE } from './kb-context'
import { PageGlyph } from './Tree'

type Hit = { id: string; title: string; icon: string | null; kind: PageKind; snippet?: string }
const DEBOUNCE_MS = 150

// Сниппет приходит текстом с маркерами ⟦ ⟧: нечётные куски становятся <mark>, HTML не вставляется.
export function Highlight({ text }: { text: string }) {
  return (
    <>
      {text.split(/⟦|⟧/).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>))}
    </>
  )
}

// Поиск по базе знаний: Ctrl/Cmd+K, стрелки, Enter. Пустой запрос показывает недавние страницы.
export function SearchDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [sel, setSel] = useState(0)
  const [failed, setFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const seq = useRef(0)
  const listId = useId()

  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    const n = ++seq.current
    const run = async () => {
      try {
        const query = q.trim()
        const rows: Hit[] = query ? await searchPages(query) : await recentPages(6)
        if (n === seq.current) { setHits(rows); setSel(0); setFailed(false) }
      } catch {
        if (n === seq.current) setFailed(true)
      }
    }
    const t = setTimeout(run, q.trim() ? DEBOUNCE_MS : 0)
    return () => clearTimeout(t)
  }, [q])

  const open = (id: string) => {
    onClose()
    router.push(`/dashboard/knowledge/${id}`)
  }
  const list = hits ?? []
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length) {
      e.preventDefault()
      setSel((sel + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length)
    } else if (e.key === 'Enter' && list[sel]) { e.preventDefault(); open(list[sel].id) }
    else if (e.key === 'Tab') e.preventDefault()
  }
  useEffect(() => document.getElementById(`${listId}-${sel}`)?.scrollIntoView({ block: 'nearest' }), [sel, listId])

  return (
    <div className="search-layer" data-search-layer="" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="search glass" role="dialog" aria-modal="true" aria-label="Поиск по базе знаний" data-search="">
        <div className="search-in">
          <IconSearch size={20} />
          <input
            ref={input}
            type="text"
            value={q}
            maxLength={200}
            placeholder="Найти страницу или текст"
            aria-label="Найти страницу или текст"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={list[sel] ? `${listId}-${sel}` : undefined}
            autoComplete="off"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
          />
        </div>
        <ul id={listId} role="listbox" aria-label={q.trim() ? 'Найдено' : 'Недавние страницы'}>
          {list.map((h, i) => (
            <li key={h.id} id={`${listId}-${i}`} role="option" aria-selected={i === sel} className="sr-opt" data-search-hit="" onMouseMove={() => setSel(i)} onClick={() => open(h.id)}>
              <PageGlyph icon={h.icon} kind={h.kind} size={18} />
              <span>
                <b>{h.title || DEFAULT_TITLE}</b>
                {h.snippet && <small><Highlight text={h.snippet} /></small>}
              </span>
            </li>
          ))}
          {hits && !list.length && <li className="sr-none" role="presentation">{q.trim() ? 'Ничего не нашлось' : 'Страниц пока нет'}</li>}
          {failed && <li className="sr-none" role="alert">Поиск не ответил, попробуйте ещё раз</li>}
        </ul>
        <div className="search-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd>выбрать</span>
          <span><kbd>Enter</kbd>открыть</span>
          <span><kbd>Esc</kbd>закрыть</span>
        </div>
      </div>
    </div>
  )
}
