'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createTag, deleteTag, setPageTag, updateTag } from '@/server/kb'
import { filterByTags, pathOf, sortNodes, TAG_COLORS, type Tag, type TagColor } from '@/lib/kb'
import { IconClose, IconPlus } from './icons'
import { DEFAULT_TITLE, useKb } from './kb-context'
import { PageGlyph } from './Tree'
import { usePopover } from './usePopover'

const COLOR_LABELS: Record<TagColor, string> = { gray: 'серый', red: 'красный', orange: 'оранжевый', yellow: 'жёлтый', green: 'зелёный', teal: 'бирюзовый', blue: 'синий', purple: 'фиолетовый' }
const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name, 'ru', { sensitivity: 'base' })

export const Dot = ({ color }: { color: TagColor }) => <i className="tag-dot" data-color={color} aria-hidden="true" />

export function TagChips({ ids }: { ids: string[] }) {
  const { tags } = useKb()
  return (
    <>
      {tags.filter((t) => ids.includes(t.id)).map((t) => (
        <span key={t.id} className="tag-chip"><Dot color={t.color} /><span>{t.name}</span></span>
      ))}
    </>
  )
}

// Ряд тегов под заголовком страницы и папки: убрать, найти имеющийся, создать новый по Enter.
export function TagRow({ pageId }: { pageId: string }) {
  const { nodes, tags, setTags, patchNode, reload } = useKb()
  const { open, setOpen, root } = usePopover()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [failed, setFailed] = useState(false)
  const listId = useId()
  const ids = nodes.find((n) => n.id === pageId)?.tagIds ?? []
  const mine = tags.filter((t) => ids.includes(t.id))

  const name = q.trim()
  const low = name.toLocaleLowerCase('ru')
  const exact = tags.find((t) => t.name.toLocaleLowerCase('ru') === low)
  const found = tags.filter((t) => !ids.includes(t.id) && t.name.toLocaleLowerCase('ru').includes(low)).sort((a, b) => Number(b === exact) - Number(a === exact))
  const options: (Tag | 'new')[] = name && !exact ? [...found, 'new'] : found

  const link = async (tagId: string, on: boolean) => {
    setFailed(false)
    patchNode(pageId, { tagIds: on ? [...ids, tagId] : ids.filter((i) => i !== tagId) })
    try {
      await setPageTag({ pageId, tagId, on })
    } catch {
      setFailed(true)
      await reload()
    }
  }
  const pick = async (o: Tag | 'new') => {
    setQ('')
    setSel(0)
    setOpen(false)
    root.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus()
    if (o !== 'new') return link(o.id, true)
    try {
      const tag = await createTag({ name })
      setTags((ts) => (ts.some((t) => t.id === tag.id) ? ts : [...ts, tag].sort(byName)))
      await link(tag.id, true)
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="tag-row" data-tag-row="">
      {mine.map((t) => (
        <span key={t.id} className="tag-chip">
          <Dot color={t.color} />
          <span>{t.name}</span>
          <button type="button" aria-label={`Убрать тег «${t.name}»`} onClick={() => link(t.id, false)}><IconClose /></button>
        </span>
      ))}
      <div className="tag-add-wrap" ref={root}>
        <button type="button" className="tag-add" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setQ(''); setSel(0); setOpen((o) => !o) }}>
          <IconPlus size={13} />
          Тег
        </button>
        {open && (
          <div className="menu-pop tag-pop" role="dialog" aria-label="Добавить тег">
            <input
              autoFocus
              value={q}
              maxLength={40}
              placeholder="Найти или создать"
              aria-label="Название тега"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={options[sel] ? `${listId}-${sel}` : undefined}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(e) => { setQ(e.target.value); setSel(0) }}
              onKeyDown={(e) => {
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
                  e.preventDefault()
                  setSel((sel + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
                } else if (e.key === 'Enter' && options[sel]) {
                  e.preventDefault()
                  void pick(options[sel])
                }
              }}
            />
            <ul id={listId} role="listbox" aria-label="Теги">
              {options.map((o, i) => (
                <li key={o === 'new' ? 'new' : o.id} id={`${listId}-${i}`} role="option" aria-selected={i === sel} onMouseMove={() => setSel(i)} onClick={() => pick(o)}>
                  {o === 'new' ? <span>Создать «{name}»</span> : <><Dot color={o.color} /><span>{o.name}</span></>}
                </li>
              ))}
              {!options.length && <li className="tag-none" role="presentation">{tags.length ? 'Все теги уже добавлены' : 'Напишите название и нажмите Enter'}</li>}
            </ul>
          </div>
        )}
      </div>
      {failed && <span className="t-error" role="alert">Тег не сохранился.</span>}
    </div>
  )
}

function ManagerRow({ tag }: { tag: Tag }) {
  const { setTags, reload } = useKb()
  const [name, setName] = useState(tag.name)
  const [error, setError] = useState('')
  const [sure, setSure] = useState(false)
  const save = async (patch: { name?: string; color?: TagColor }) => {
    setError('')
    try {
      const res = await updateTag({ id: tag.id, ...patch })
      if ('taken' in res) {
        setError('Такой тег уже есть.')
        setName(tag.name)
      } else {
        setName(res.name)
        setTags((ts) => ts.map((t) => (t.id === res.id ? res : t)).sort(byName))
      }
    } catch {
      setError('Не получилось сохранить.')
    }
  }
  const rename = () => {
    const next = name.trim()
    if (!next) setName(tag.name)
    else if (next !== tag.name) void save({ name: next })
  }
  const remove = async () => {
    if (!sure) return setSure(true)
    try {
      await deleteTag(tag.id)
      setTags((ts) => ts.filter((t) => t.id !== tag.id))
      await reload()
    } catch {
      setError('Не получилось удалить.')
    }
  }
  return (
    <li data-tag-edit={tag.id}>
      <div className="tag-edit-head">
        <input className="tag-name" value={name} maxLength={40} aria-label={`Название тега «${tag.name}»`} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rename() } }} />
        <button type="button" className={'btn btn-sm ' + (sure ? 'btn-danger' : 'btn-secondary')} aria-label={sure ? `Точно удалить тег «${tag.name}»` : `Удалить тег «${tag.name}»`} onClick={remove} onBlur={() => setSure(false)}>
          {sure ? 'Точно?' : 'Удалить'}
        </button>
      </div>
      <div className="tag-colors" role="group" aria-label={`Цвет тега «${tag.name}»`}>
        {TAG_COLORS.map((c) => (
          <button key={c} type="button" aria-label={COLOR_LABELS[c]} aria-pressed={c === tag.color} onClick={() => save({ color: c })}>
            <Dot color={c} />
          </button>
        ))}
      </div>
      {error && <p className="t-error" role="alert">{error}</p>}
    </li>
  )
}

function TagManager({ onClose }: { onClose: () => void }) {
  const { tags } = useKb()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} className="kb-confirm kb-tags-dialog" aria-labelledby="kb-tags-title" onClose={onClose} data-tag-manager="">
      <h2 id="kb-tags-title">Теги</h2>
      {tags.length ? (
        <ul>{tags.map((t) => <ManagerRow key={t.id} tag={t} />)}</ul>
      ) : (
        <p>Тегов не осталось.</p>
      )}
      <form method="dialog">
        <button type="submit" className="btn btn-secondary btn-sm">Готово</button>
      </form>
    </dialog>
  )
}

// Фильтр в боковой панели. Появляется, когда есть хотя бы один тег.
export function TagFilter({ selected, onToggle, onReset }: { selected: string[]; onToggle: (id: string) => void; onReset: () => void }) {
  const { tags } = useKb()
  const [managing, setManaging] = useState(false)
  if (!tags.length && !managing) return null
  return (
    <div className="kb-filter" data-tag-filter="">
      <div className="kb-filter-head">
        <span className="label">Теги</span>
        {selected.length > 0 && <button type="button" className="kb-link-btn" onClick={onReset}>Сбросить</button>}
        <button type="button" className="kb-link-btn" aria-label="Управление тегами" onClick={() => setManaging(true)}>Изменить</button>
      </div>
      <div className="kb-filter-list" role="group" aria-label="Фильтр по тегам">
        {tags.map((t) => (
          <button key={t.id} type="button" className="tag-chip" aria-pressed={selected.includes(t.id)} onClick={() => onToggle(t.id)}>
            <Dot color={t.color} />
            <span>{t.name}</span>
          </button>
        ))}
      </div>
      {managing && <TagManager onClose={() => setManaging(false)} />}
    </div>
  )
}

// Результат фильтра: плоский список с путём.
export function FilterList({ selected, onNavigate }: { selected: string[]; onNavigate: () => void }) {
  const { nodes, sort } = useKb()
  const current = useParams<{ id?: string }>().id
  const hits = useMemo(() => sortNodes(filterByTags(nodes, selected), sort === 'manual' ? 'title' : sort), [nodes, selected, sort])
  return (
    <nav aria-label="Страницы с выбранными тегами" data-filter-list="">
      {hits.length ? (
        <ul className="kb-hits">
          {hits.map((n) => (
            <li key={n.id} data-filter-hit={n.id}>
              <Link href={`/dashboard/knowledge/${n.id}`} aria-current={n.id === current ? 'page' : undefined} onClick={onNavigate}>
                <PageGlyph icon={n.icon} kind={n.kind} />
                <span>
                  <b>{n.title || DEFAULT_TITLE}</b>
                  <small>{pathOf(nodes, n.id).map((p) => p.title || DEFAULT_TITLE).join(' / ') || 'В корне'}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="kb-none">С таким набором тегов ничего нет.</p>
      )}
    </nav>
  )
}
