'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Playlist } from '@/lib/music/types'
import { PlayerProvider, usePlayer } from '@/components/player/PlayerProvider'
import { MusicTab } from './MusicTab'
import { sendToChat, tmaSource, type TmaTrack } from './music-source'
import { api, ApiError, applyTheme, getWebApp, SESSION_EXPIRED, type WebApp } from './webapp'
import { NotePanel, type SavedNote, type Tag } from './NotePanel'
import { UploadPanel } from './UploadPanel'
import { FeedPanel, type FeedItem } from './FeedPanel'
import { Check } from './icons'

type TabId = 'note' | 'upload' | 'feed' | 'music'
const TABS: { id: TabId; label: string }[] = [
  { id: 'note', label: 'Заметка' },
  { id: 'upload', label: 'Загрузка' },
  { id: 'feed', label: 'Лента' },
  { id: 'music', label: 'Музыка' },
]
type Library = { tracks: TmaTrack[]; playlists: Playlist[] }
const NO_TRACKS: TmaTrack[] = []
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

// Большой плеер и Telegram: BackButton его закрывает (обработчик отдаётся наверх), вертикальные жесты не сворачивают приложение.
function PlayerBridge({ tg, onPlayer }: { tg: WebApp; onPlayer: (close: (() => void) | null) => void }) {
  const { open, closeFull } = usePlayer()
  useEffect(() => {
    onPlayer(open ? closeFull : null)
    if (!open || !tg.isVersionAtLeast?.('7.7')) return
    tg.disableVerticalSwipes?.()
    return () => tg.enableVerticalSwipes?.()
  }, [tg, open, closeFull, onPlayer])
  return null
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

  const [music, setMusic] = useState<Library | null>(null)
  const [musicError, setMusicError] = useState<string | null>(null)
  const [closePlayer, setClosePlayer] = useState<(() => void) | null>(null)
  const onPlayer = useCallback((close: (() => void) | null) => setClosePlayer(() => close), [])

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
    if (tab !== 'note' || closePlayer) {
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
  }, [tg, tab, canSave, saving, closePlayer])

  // BackButton: сначала закрывает большой плеер, потом с других вкладок возвращает к заметке.
  useEffect(() => {
    if (!tg) return
    const bb = tg.BackButton
    if (tab === 'note' && !closePlayer) {
      bb.hide()
      return
    }
    const back = closePlayer ?? (() => setTab('note'))
    bb.show()
    bb.onClick(back)
    return () => bb.offClick(back)
  }, [tg, tab, closePlayer])

  // Список и свежие адреса при каждом открытии вкладки: бот мог добавить треки. initData живёт час,
  // позже остаётся уже загруженный список.
  useEffect(() => {
    if (!tg || tab !== 'music') return
    api<Library>(tg, '/api/tma/music').then(
      (next) => (setMusic(next), setMusicError(null)),
      (e) => setMusicError(e instanceof ApiError && e.status === 401 ? SESSION_EXPIRED : message(e)),
    )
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
    <PlayerProvider source={tmaSource} tracks={music?.tracks ?? NO_TRACKS} compact onSend={sendToChat} sendNote="Играет, пока приложение открыто">
    <PlayerBridge tg={tg} onPlayer={onPlayer} />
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
          {tab === 'music' && <MusicTab playlists={music?.playlists ?? []} loaded={music !== null} error={musicError} />}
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
    </PlayerProvider>
  )
}
