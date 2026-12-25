'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, Reorder, motion, useDragControls } from 'motion/react'
import type { Work } from '@/content/works'
import { EASE_OUT } from '@/components/shell/motion'
import { TYPE_LABEL } from '@/lib/works'
import { reorderWorks, setShowOnSite } from '@/server/works'
import { Cover, drawingOf, Grip, host } from './parts'
import { SiteCard } from './SiteCard'
import { WorkForm } from './WorkForm'

type Toast = { text: string; kind: 'ok' | 'error' }

function Row({ w, index, list, setList, selected, onSelect, onEdit, onToggle }: {
  w: Work
  index: number
  list: Work[]
  setList: (l: Work[]) => void
  selected: boolean
  onSelect: (id: string) => void
  onEdit: (w: Work, el: HTMLElement) => void
  onToggle: (w: Work) => void
}) {
  const controls = useDragControls()
  // Клавиатурная замена перетаскиванию: Alt и стрелки.
  const move = (dir: number) => {
    const j = index + dir
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[index], next[j]] = [next[j], next[index]]
    setList(next)
  }
  return (
    <Reorder.Item
      as="li"
      value={w}
      data-work-item={w.id}
      dragListener={false}
      dragControls={controls}
      className={`work-row${w.showOnSite ? '' : ' is-hidden'}${selected ? ' is-selected' : ''}`}
      whileDrag={{ scale: 1.015 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      <button
        type="button"
        className="drag-handle"
        data-drag-handle=""
        aria-label={`Переместить «${w.title.ru}», Alt и стрелки вверх или вниз`}
        onPointerDown={(e) => {
          e.preventDefault()
          controls.start(e)
        }}
        onKeyDown={(e) => {
          if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); move(1) }
          if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
        }}
      >
        <Grip />
      </button>
      <span className="work-cover" aria-hidden="true"><Cover cover={w.cover} drawing={drawingOf(list, w.id, w.type)} /></span>
      <button type="button" className="work-meta" aria-label={`Показать превью «${w.title.ru}»`} onClick={() => onSelect(w.id)}>
        <span className="work-title" data-work-title="">{w.title.ru}</span>
        <span className="work-sub">{TYPE_LABEL[w.type]}{host(w.link) ? ` · ${host(w.link)}` : ''}</span>
      </button>
      <span className="work-state" aria-hidden="true">{w.showOnSite ? 'На сайте' : 'Скрыта'}</span>
      <button type="button" className="switch" role="switch" data-work-visible="" aria-checked={w.showOnSite} aria-label={`Показывать «${w.title.ru}» на сайте`} onClick={() => onToggle(w)} />
      <button type="button" className="btn btn-secondary btn-sm work-edit" data-work-edit="" aria-label={`Изменить «${w.title.ru}»`} onClick={(e) => onEdit(w, e.currentTarget)}>
        <span>Изменить</span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 2.5l3 3L6 13H3v-3z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
      </button>
    </Reorder.Item>
  )
}

export function PortfolioView({ initial }: { initial: Work[] }) {
  const [list, setList] = useState(initial)
  const [saved, setSaved] = useState(() => initial.map((w) => w.id)) // порядок, сохранённый в БД
  const [form, setForm] = useState<{ work: Work | null } | null>(null)
  const [sel, setSel] = useState<string | null>(initial[0]?.id ?? null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [saving, setSaving] = useState(false)
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  const dirty = list.map((w) => w.id).join() !== saved.join()
  const shown = list.filter((w) => w.showOnSite).length
  const selected = list.find((w) => w.id === sel) ?? list[0]

  const open = (work: Work | null, el: HTMLElement) => {
    opener.current = el
    setForm({ work })
  }
  const close = () => {
    setForm(null)
    requestAnimationFrame(() => {
      const el = opener.current
      if (el?.isConnected) el.focus()
    })
  }

  const onSaved = (w: Work, isNew: boolean, note?: string) => {
    if (isNew) {
      setList((l) => [...l, w])
      setSaved((s) => [...s, w.id])
      setSel(w.id)
    } else setList((l) => l.map((x) => (x.id === w.id ? w : x)))
    setToast(note ? { text: note, kind: 'error' } : { text: isNew ? 'Работа добавлена' : 'Изменения сохранены', kind: 'ok' })
    close()
  }
  const onDeleted = (id: string) => {
    setList((l) => l.filter((x) => x.id !== id))
    setSaved((s) => s.filter((x) => x !== id))
    setToast({ text: 'Работа удалена', kind: 'ok' })
    setForm(null)
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-work-add]')?.focus())
  }

  const toggle = async (w: Work) => {
    const on = !w.showOnSite
    const patch = (v: boolean) => setList((l) => l.map((x) => (x.id === w.id ? { ...x, showOnSite: v } : x)))
    patch(on)
    try {
      await setShowOnSite(w.id, on)
    } catch {
      patch(!on)
      setToast({ text: 'Не удалось изменить отметку', kind: 'error' })
    }
  }

  const saveOrder = async () => {
    setSaving(true)
    try {
      await reorderWorks(list.map((w) => w.id))
      setSaved(list.map((w) => w.id))
      setToast({ text: 'Порядок сохранён', kind: 'ok' })
    } catch {
      setToast({ text: 'Не удалось сохранить порядок', kind: 'error' })
    }
    setSaving(false)
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="pf-page" data-portfolio-admin="">
        <header className="page-head">
          <div>
            <p className="label">Портфолио</p>
            <h1 className="page-title">
              Мои <em className="hl">работы</em>
            </h1>
            <p className="page-sub">
              <span data-visible-count="">{shown} из {list.length}</span> на сайте. Порядок в списке тот же, что на сайте.
            </p>
          </div>
          <div className="tools">
            <a className="btn btn-secondary btn-sm" href="/ru/portfolio" target="_blank" rel="noopener">Открыть на сайте</a>
            <button type="button" className="btn btn-primary btn-sm" data-work-add="" onClick={(e) => open(null, e.currentTarget)}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              Добавить работу
            </button>
          </div>
        </header>
        <div className="pf">
          <div>
            <div className="pf-order">
              <button type="button" className="btn btn-primary btn-sm" data-save-order="" disabled={!dirty || saving} onClick={saveOrder}>Сохранить порядок</button>
              <p className="small" aria-live="polite">{dirty ? 'Порядок изменён, на сайте пока прежний.' : 'Потяните за ручку слева, чтобы поменять порядок.'}</p>
            </div>
            {list.length === 0 ? (
              <p className="pf-empty" data-work-none="">Работ пока нет. Добавьте первую.</p>
            ) : (
              <Reorder.Group as="ul" axis="y" values={list} onReorder={setList} className="pf-list" aria-label="Работы, по порядку на сайте">
                {list.map((w, i) => (
                  <Row key={w.id} w={w} index={i} list={list} setList={setList} selected={w.id === selected?.id} onSelect={setSel} onEdit={open} onToggle={toggle} />
                ))}
              </Reorder.Group>
            )}
          </div>
          <aside className="pf-side" aria-label="Превью выбранной работы">
            <p className="label">
              <span>Карточка на сайте</span>
              <span>{selected ? `${list.indexOf(selected) + 1} / ${list.length}` : ''}</span>
            </p>
            {selected && <SiteCard w={{ title: selected.title.ru, summary: selected.summary.ru, type: selected.type, year: selected.year, link: selected.link ?? '', showOnSite: selected.showOnSite, cover: selected.cover, drawing: drawingOf(list, selected.id, selected.type) }} />}
          </aside>
        </div>
        <AnimatePresence>{form && <WorkForm key={form.work?.id ?? 'new'} work={form.work} list={list} onSaved={onSaved} onDeleted={onDeleted} onClose={close} />}</AnimatePresence>
        <AnimatePresence mode="wait">
          {toast && (
            <motion.div
              key={toast.text}
              className="pf-toast"
              role="status"
              data-toast=""
              data-kind={toast.kind}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
