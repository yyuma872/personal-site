'use client'

import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { CAT_LABEL, CAT_ONE, CATEGORIES, EXT_LABEL, fmtDate, fmtSize, type Category, type DocItem, type SiteLocale } from '@/lib/documents'
import { deleteDocument, listDocuments, renameDocument, setShowOnSite } from '@/server/documents'
import { EASE_OUT } from '@/components/shell/motion'
import { EncBadge, Ico, Paper } from './parts'
import { Preview } from './Preview'
import { uploadDocument, type UploadProgress } from './upload'

const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10
  const b = n % 100
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many
}

function useMedia(q: string) {
  const [m, setM] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const f = () => setM(mq.matches)
    mq.addEventListener('change', f)
    f()
    return () => mq.removeEventListener('change', f)
  }, [q])
  return m
}

const STAGES = [
  ['upload', 'Загружаю'],
  ['encrypt', 'Шифрую'],
  ['done', 'Готово'],
] as const

function DocRow({ doc, selected, onOpen }: { doc: DocItem; selected: boolean; onOpen: (id: string, el: HTMLElement) => void }) {
  return (
    <li>
      <button type="button" className="doc" data-doc={doc.id} data-category={doc.category} aria-current={selected ? 'true' : undefined} onClick={(e) => onOpen(doc.id, e.currentTarget)}>
        <span className="ft" aria-hidden="true">
          {EXT_LABEL[doc.mime]}
        </span>
        <span className="doc-thumb" aria-hidden="true">
          <Paper doc={doc} />
        </span>
        <span className="doc-text">
          <span className="doc-name">{doc.name}</span>
          <span className="doc-meta">
            {CAT_ONE[doc.category]} · {fmtSize(doc.size)} · {fmtDate(doc.createdAt)}
          </span>
        </span>
        {doc.showOnSite ? (
          <span className="site-chip" data-site-chip="">
            На сайте · {doc.locale?.toUpperCase()}
          </span>
        ) : null}
        <EncBadge />
      </button>
    </li>
  )
}

export function DocumentsView({ initial }: { initial: DocItem[] }) {
  const drawer = useMedia('(max-width: 1180px)')
  const [docs, setDocs] = useState(initial)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Set<string> | null>(null)
  const [cat, setCat] = useState<Category | 'all'>('all')
  const [upCat, setUpCat] = useState<Category>('other')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [selId, setSelId] = useState<string | null>(null)
  const [up, setUp] = useState<(UploadProgress & { name: string }) | null>(null)
  const [upError, setUpError] = useState('')
  const [over, setOver] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const busyUp = useRef(false)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  // Названия зашифрованы в БД: ищет сервер после расшифровки. Ответ на устаревший запрос отбрасываем.
  useEffect(() => {
    const needle = q.trim()
    if (!needle) return
    let live = true
    const t = setTimeout(async () => {
      const res = await listDocuments({ q: needle }).catch(() => null)
      if (live && res) setFound(new Set(res.map((d) => d.id)))
    }, 200)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])

  const searching = q.trim() !== ''
  const sel = docs.find((d) => d.id === selId) ?? null
  const shown = docs.filter((d) => (cat === 'all' || d.category === cat) && (!searching || found?.has(d.id)))
  const total = docs.reduce((s, d) => s + d.size, 0)

  const patch = (d: DocItem) => setDocs((l) => l.map((x) => (x.id === d.id ? d : x)))
  const open = (id: string, el: HTMLElement) => {
    opener.current = el
    setSelId(id)
  }
  const close = (refocus: boolean) => {
    setSelId(null)
    if (refocus)
      requestAnimationFrame(() => {
        const el = opener.current
        ;(el && el.isConnected ? el : searchRef.current)?.focus()
      })
  }
  const rename = async (name: string) => patch(await renameDocument({ id: selId, name }))
  const remove = async () => {
    const d = sel!
    await deleteDocument({ id: d.id })
    setDocs((l) => l.filter((x) => x.id !== d.id))
    setSelId(null)
    setToast(`Удалено: ${d.name}`)
    requestAnimationFrame(() => (listRef.current?.querySelector<HTMLElement>('[data-doc]') ?? searchRef.current)?.focus())
  }
  // Отметка «на сайте» снимает старую на том же языке: проще перечитать список.
  const site = async (on: boolean, locale: SiteLocale) => {
    await setShowOnSite({ id: selId, on, locale })
    setDocs(await listDocuments())
  }

  const ingest = async (files: File[]) => {
    if (busyUp.current || !files.length) return
    busyUp.current = true
    setUpError('')
    for (const f of files) {
      try {
        const doc = await uploadDocument(f, upCat, (p) => setUp({ ...p, name: f.name }))
        setDocs((l) => [doc, ...l])
        await new Promise((r) => setTimeout(r, 700))
      } catch (e) {
        setUpError(`${f.name}: ${(e as Error).message}`)
        break
      }
    }
    setUp(null)
    busyUp.current = false
  }
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    ingest(files)
  }
  const stage = up ? STAGES.findIndex(([s]) => s === up.stage) : 0

  return (
    <MotionConfig reducedMotion="user">
      <div className="docs-page">
        <header className="page-head">
          <div>
            <p className="label">Хранилище</p>
            <h1 className="page-title">
              Мои <em className="hl">документы</em>
            </h1>
            <p className="page-sub">
              <Ico n="lock" size={16} />
              {docs.length} {plural(docs.length, 'файл', 'файла', 'файлов')}, содержимое и названия зашифрованы
            </p>
          </div>
          <div className="store">
            <span className="small">
              Занято <b data-doc-total="">{fmtSize(total)}</b>
            </span>
          </div>
        </header>

        <div className="docs">
          <div className="docs-main">
            <div
              className={`drop ${over ? 'is-over' : ''}`}
              data-upload-drop=""
              role="group"
              aria-label="Загрузка документов"
              onDragOver={(e) => {
                e.preventDefault()
                setOver(true)
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setOver(false)
                ingest([...e.dataTransfer.files])
              }}
            >
              {up ? (
                <div className="up-prog" role="progressbar" aria-label="Загрузка файла" aria-valuemin={0} aria-valuemax={100} aria-valuenow={up.pct} data-upload-progress="">
                  <div className="up-top">
                    <b>{up.name}</b>
                    <span className="up-stage" aria-live="polite">
                      <span data-upload-stage="" style={{ margin: 0, color: 'inherit', fontWeight: 600 }}>
                        {STAGES[stage][1]}
                        {up.stage === 'done' ? '' : '…'}
                      </span>
                      <span>{up.pct}%</span>
                    </span>
                  </div>
                  <div className="up-track">
                    <i style={{ transform: `scaleX(${up.pct / 100})` }} />
                  </div>
                  <div className="up-steps">
                    {STAGES.map(([s, label], i) => (
                      <span key={s} aria-current={i === stage ? 'step' : undefined}>
                        {i < stage ? '✓ ' : ''}
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="drop-info">
                    <span className="drop-ico" aria-hidden="true">
                      <Ico n="up" size={22} />
                    </span>
                    <span>
                      <b>Перетащите файлы сюда</b>
                      {upError ? (
                        <span className="up-error" role="alert" data-upload-error="">
                          {upError}
                        </span>
                      ) : (
                        <span className="small">PDF, PNG или JPG до 4 МБ. Сервер шифрует файл и название.</span>
                      )}
                    </span>
                  </div>
                  <div className="drop-side">
                    <select className="input" aria-label="Раздел для новых файлов" data-upload-category="" value={upCat} onChange={(e) => setUpCat(e.target.value as Category)}>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CAT_LABEL[c]}
                        </option>
                      ))}
                    </select>
                    <label className="btn btn-primary btn-sm">
                      <input type="file" className="sr-only" multiple accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={pick} data-upload-input="" />
                      Выбрать файл
                    </label>
                  </div>
                </>
              )}
            </div>

            <div className="dtools">
              <div className="search">
                <Ico n="search" />
                <input
                  ref={searchRef}
                  type="search"
                  className="input"
                  data-doc-search=""
                  aria-label="Поиск по названию"
                  placeholder="Найти по названию"
                  autoComplete="off"
                  maxLength={200}
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value)
                    setFound(null)
                  }}
                />
              </div>
              <div className="seg seg-view" role="group" aria-label="Вид списка">
                <button type="button" data-doc-view="list" aria-pressed={view === 'list'} aria-label="Список" onClick={() => setView('list')}>
                  <Ico n="list" size={16} />
                </button>
                <button type="button" data-doc-view="grid" aria-pressed={view === 'grid'} aria-label="Сетка" onClick={() => setView('grid')}>
                  <Ico n="grid" size={16} />
                </button>
              </div>
            </div>
            <div className="chips" role="group" aria-label="Раздел">
              <button type="button" className="chip" data-doc-filter="all" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>
                Все <em>{docs.length}</em>
              </button>
              {CATEGORIES.filter((c) => docs.some((d) => d.category === c)).map((c) => (
                <button key={c} type="button" className="chip" data-doc-filter={c} aria-pressed={cat === c} onClick={() => setCat(c)}>
                  {CAT_LABEL[c]} <em>{docs.filter((d) => d.category === c).length}</em>
                </button>
              ))}
            </div>

            <div className="stack" ref={listRef} aria-busy={searching && !found}>
              {shown.length ? (
                <ul className={`doc-rows ${view === 'grid' ? 'is-grid' : ''}`} data-view={view} aria-label="Документы">
                  {shown.map((d) => (
                    <DocRow key={d.id} doc={d} selected={d.id === selId} onOpen={open} />
                  ))}
                </ul>
              ) : searching && !found ? null : (
                <div className="pv-empty" style={{ position: 'static', display: 'grid', minHeight: 200 }} data-doc-none="">
                  {docs.length ? (
                    <>
                      <p>
                        <b>Ничего не нашлось</b>
                      </p>
                      <p className="small">
                        Нет документов{searching ? ` по запросу «${q}»` : ''}
                        {cat !== 'all' ? ` в разделе «${CAT_LABEL[cat]}»` : ''}.
                      </p>
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => {
                          setQ('')
                          setCat('all')
                        }}
                      >
                        Сбросить поиск
                      </button>
                    </>
                  ) : (
                    <>
                      <p>
                        <b>Документов пока нет</b>
                      </p>
                      <p className="small">Загрузите первый файл: он сохранится зашифрованным.</p>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <aside className="docs-aside" aria-label="Предпросмотр">
            {!sel && (
              <div className="pv-empty" data-doc-empty="">
                <Ico n="file" size={32} />
                <p>
                  <b>Выберите документ</b>
                </p>
                <p className="small">Здесь появится предпросмотр, сведения и действия.</p>
              </div>
            )}
            {sel && drawer && (
              <motion.div className="scrim" onClick={() => close(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, ease: EASE_OUT }} />
            )}
            {sel && <Preview key={sel.id} doc={sel} drawer={drawer} onClose={close} onRename={rename} onDelete={remove} onSite={site} />}
          </aside>
        </div>
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast}
              className="toast"
              role="status"
              data-toast=""
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
            >
              <Ico n="check" size={16} />
              <span>{toast}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
