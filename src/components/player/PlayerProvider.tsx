'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Track } from '@/lib/music/types'
import { createEngine, type Engine, type PlayerSource, type PlayerState } from './engine'
import { FullPlayer } from './FullPlayer'
import { hotkey, keyIsBusy } from './keys'
import { MiniPlayer } from './MiniPlayer'

type Ctx = {
  engine: Engine
  open: boolean
  /** from: откуда вырастает обложка большого плеера. */
  openFull: (from?: Element | null) => void
  closeFull: () => void
  say: (text: string) => void
  /** Отправить трек в чат Telegram. Нет: кнопки не показываются. */
  send?: (id: string) => void
  sending: boolean
  sendNote?: string
}

export type SendTrack = (id: string) => Promise<{ ok: true } | { ok: false; error: string }>

const PlayerContext = createContext<Ctx | null>(null)

export function usePlayer(): Ctx & { state: PlayerState } {
  const ctx = useContext(PlayerContext)
  if (!ctx) throw new Error('usePlayer вне PlayerProvider')
  const state = useSyncExternalStore(ctx.engine.subscribe, ctx.engine.snapshot, ctx.engine.snapshot)
  return { ...ctx, state }
}

type Props = {
  source: PlayerSource
  tracks: Track[]
  /** Раскладка карточкой на любой ширине (Mini App). */
  compact?: boolean
  /** Кабинет даёт server action, Mini App свой маршрут. */
  onSend?: SendTrack
  /** Подпись рядом с «Отправить в чат». */
  sendNote?: string
  children: ReactNode
}

export function PlayerProvider({ source, tracks, compact, onSend, sendNote, children }: Props) {
  const [engine] = useState(() => createEngine(source, tracks))
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<{ text: string; key: number } | null>(null)
  const origin = useRef<DOMRect | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const known = useRef(tracks)

  const say = useCallback((text: string) => setNotice({ text, key: Date.now() }), [])
  // Ошибки ядра показываются тем же сообщением.
  useEffect(() => {
    let last = ''
    return engine.subscribe(() => {
      const { error } = engine.snapshot()
      if (error && error !== last) say(error)
      last = error
    })
  }, [engine, say])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 2600)
    return () => clearTimeout(t)
  }, [notice])

  const [sending, setSending] = useState(false)
  const busy = useRef(false)
  const send = useMemo(
    () =>
      onSend &&
      (async (id: string) => {
        if (busy.current) return
        busy.current = true
        setSending(true)
        say('Отправляю…')
        try {
          const res = await onSend(id)
          say(res.ok ? 'Отправлено в чат' : res.error)
        } catch {
          say('Нет связи с сервером. Попробуйте ещё раз.')
        } finally {
          busy.current = false
          setSending(false)
        }
      }),
    [onSend, say],
  )

  const openFull = useCallback((from?: Element | null) => {
    origin.current = from?.getBoundingClientRect() ?? null
    opener.current = document.activeElement as HTMLElement | null
    setOpen(true)
  }, [])
  const closeFull = useCallback(() => {
    setOpen(false)
    // Фокус возвращаем туда, откуда открыли: после снятия inert.
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }))
  }, [])
  const value = useMemo(() => ({ engine, open, openFull, closeFull, say, send, sending, sendNote }), [engine, open, openFull, closeFull, say, send, sending, sendNote])

  // Свежий список с сервера (router.refresh). Первый уже в ядре.
  useEffect(() => {
    if (known.current === tracks) return
    const first = !known.current.length
    engine.setLibrary((known.current = tracks))
    // Список пришёл после запуска (Mini App): вернуть трек и позицию.
    if (first) engine.restore()
  }, [engine, tracks])

  useEffect(() => {
    engine.restore()
    const save = () => engine.save()
    const key = (e: KeyboardEvent) => {
      const action = hotkey(e)
      if (!action || e.defaultPrevented || !engine.snapshot().currentId || keyIsBusy(e.target)) return
      e.preventDefault()
      if (action === 'toggle') engine.toggle()
      else if (action === 'next') engine.step(1)
      else if (action === 'prev') engine.step(-1)
      else engine.seekBy(action === 'forward' ? 5 : -5)
    }
    addEventListener('pagehide', save)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('pagehide', save)
      removeEventListener('keydown', key)
      // Уход из кабинета (выход, сессия кончилась): музыка замолкает.
      engine.destroy()
    }
  }, [engine])

  const hasTrack = useSyncExternalStore(engine.subscribe, () => !!engine.snapshot().currentId, () => false)
  // Трек удалили: большой плеер закрывается вместе с мини.
  if (open && !hasTrack) setOpen(false)

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {hasTrack && (
        <>
          <MiniPlayer />
          <FullPlayer compact={compact} origin={origin} />
        </>
      )}
      <div className={`pl-toast${notice ? ' on' : ''}`} role="status">
        {notice?.text}
      </div>
    </PlayerContext.Provider>
  )
}
