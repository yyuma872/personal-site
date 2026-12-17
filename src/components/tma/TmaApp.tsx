'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, applyTheme, getWebApp, type WebApp } from './webapp'
import { NotePanel, type SavedNote, type Tag } from './NotePanel'
import { UploadPanel } from './UploadPanel'
import { FeedPanel, type FeedItem } from './FeedPanel'
import { Check } from './icons'

type TabId = 'note' | 'upload' | 'feed'
const TABS: { id: TabId; label: string }[] = [
  { id: 'note', label: 'Заметка' },
  { id: 'upload', label: 'Загрузка' },
  { id: 'feed', label: 'Лента' },
]
type FeedPage = { items: FeedItem[]; nextCursor: string | null }
const stamp = () =>
  new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date())
const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Не получилось, попробуйте ещё раз')

function Skeleton() {
  return (
    <div className="tg-stage">
      <div className="tg-app" data-skeleton aria-hidden="true">
        <div className="sk">
          <span className="bone" style={{ height: 46, borderRadius: 999 }} />
          <span className="bone" style={{ width: '82%', height: 38, marginTop: 30 }} />
          <span className="bone" style={{ width: '60%', height: 14, marginTop: 18 }} />
          <span className="bone" style={{ height: 210, marginTop: 28, borderRadius: 22 }} />
        </div>
      </div>
    </div>
  )
}

function Gate({ title, text }: { title: string; text: string }) {
  return (
    <main className="gate">
      <h1 className="tg-h1">{title}</h1>
      <p>{text}</p>
    </main>
  )
}

export function TmaApp() {
  const [tg, setTg] = useState<WebApp | null>(null)
  const [phase, setPhase] = useState<'boot' | 'outside' | 'ready'>('boot')
  const [tab, setTab] = useState<TabId>('note')

  const [text, setText] = useState('')
  const [tag, setTag] = useState<Tag | null>(null)
  const [saving, setSaving] = useState(false)
  const [notes, setNotes] = useState<SavedNote[]>([])
  const [noteError, setNoteError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const noteSeq = useRef(0)

  const [feed, setFeed] = useState<FeedItem[] | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [feedError, setFeedError] = useState<string | null>(null)

  // Запуск: SDK читает initData, мы берём тему и сообщаем Telegram, что приложение готово.
  useEffect(() => {
    const w = getWebApp()
    if (!w || !w.initData) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- window.Telegram есть только на клиенте: до монтирования SSR показывает скелетон
      setPhase('outside')
      return
    }
    w.ready()
    w.expand()
    applyTheme(w)
    const onTheme = () => applyTheme(w)
    w.onEvent('themeChanged', onTheme)
    setTg(w)
    setPhase('ready')
    return () => w.offEvent('themeChanged', onTheme)
  }, [])

  const save = useCallback(async () => {
    if (!tg || saving || !text.trim()) return
    setSaving(true)
    setNoteError(null)
    try {
      await api(tg, '/api/tma/notes', {
        method: 'POST',
        json: { text: text.trim(), ...(tag ? { tag } : {}) },
      })
      setNotes((n) => [{ id: ++noteSeq.current, text: text.trim(), tag, time: stamp() }, ...n].slice(0, 5))
      setText('')
      setTag(null)
      setToast('Сохранено во «Входящие»')
    } catch (e) {
      setNoteError(message(e))
    } finally {
      setSaving(false)
    }
  }, [tg, saving, text, tag])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  // MainButton: «Сохранить» только на вкладке заметки, активна при непустом тексте.
  const saveRef = useRef(save)
  useEffect(() => {
    saveRef.current = save
  }, [save])
  const canSave = text.trim().length > 0 && !saving
  useEffect(() => {
    if (!tg) return
    const mb = tg.MainButton
    if (tab !== 'note') {
      mb.hide()
      return
    }
    const click = () => void saveRef.current()
    const css = getComputedStyle(document.documentElement)
    mb.setParams?.({ color: css.getPropertyValue('--accent').trim(), text_color: css.getPropertyValue('--accent-ink').trim() })
    mb.setText('Сохранить')
    mb.show()
    if (canSave) mb.enable()
    else mb.disable()
    if (saving) mb.showProgress()
    else mb.hideProgress()
    mb.onClick(click)
    return () => mb.offClick(click)
  }, [tg, tab, canSave, saving])

  // BackButton: на вкладках «Загрузка» и «Лента» возвращает к заметке.
  useEffect(() => {
    if (!tg) return
    const bb = tg.BackButton
    if (tab === 'note') {
      bb.hide()
      return
    }
    const back = () => setTab('note')
    bb.show()
    bb.onClick(back)
    return () => bb.offClick(back)
  }, [tg, tab])

  const loadFeed = useCallback(
    async (after?: string) => {
      if (!tg) return
      try {
        const page = await api<FeedPage>(tg, `/api/tma/feed?limit=20${after ? `&cursor=${encodeURIComponent(after)}` : ''}`)
        setFeed((prev) => (after && prev ? [...prev, ...page.items] : page.items))
        setCursor(page.nextCursor)
        setFeedError(null)
      } catch (e) {
        setFeedError(message(e))
      }
    },
    [tg],
  )
  // Лента грузится при запуске (значок непрочитанных на вкладке) и при каждом открытии вкладки.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- загрузка с сервера при смене вкладки
    if (tg && (tab === 'feed' || feed === null)) void loadFeed()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tg, tab])

  const markRead = useCallback(
    async (ids: string[]) => {
      if (!tg) return
      setFeed((f) => f?.map((i) => (ids.includes(i.id) ? { ...i, read: true } : i)) ?? f)
      try {
        await api(tg, '/api/tma/feed/read', { method: 'POST', json: { ids } })
      } catch (e) {
        setFeedError(message(e))
        void loadFeed()
      }
    },
    [tg, loadFeed],
  )

  if (phase === 'boot') return <Skeleton />
  if (phase === 'outside' || !tg) return <Gate title="Откройте из Telegram" text="Это Mini App личного бота. В браузере она не работает: откройте её кнопкой в чате с ботом." />

  const unread = feed?.filter((i) => !i.read).length ?? 0
  return (
    <div className="tg-stage">
      <div className="tg-app">
        <div className="tg-body">
          <div className="tabs-bar">
            <div className="tabs" role="tablist" aria-label="Разделы">
              {TABS.map((t) => (
                <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                  {t.label}
                  {t.id === 'feed' && unread > 0 && (
                    <span className="badge" aria-label={`непрочитанных: ${unread}`}>
                      {unread}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          {tab === 'note' && <NotePanel text={text} tag={tag} notes={notes} error={noteError} onText={setText} onTag={setTag} />}
          {tab === 'upload' && <UploadPanel tg={tg} />}
          {tab === 'feed' && <FeedPanel items={feed} error={feedError} hasMore={cursor !== null} onMore={() => cursor && void loadFeed(cursor)} onRead={markRead} />}
        </div>
        {toast && (
          <div className="toast-zone">
            <div className="toast" role="status">
              <Check />
              {toast}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
