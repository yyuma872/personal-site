import type { Track } from '@/lib/music/types'
import { decodeWave, type Wave } from '@/lib/music/wave'
import { artNumber, drawnPng } from './art'
import { computeWave, MAX_ANALYZE_BYTES } from './wave-compute'

// Ядро плеера: один audio, очередь, таймер сна, Media Session, память браузера. Без React и без server actions:
// адреса и волну даёт PlayerSource, поэтому тот же модуль подходит кабинету и Mini App.
export type PlayerSource = {
  /** Адрес звука. Обычная строка: play() должен идти прямо из нажатия (iPhone). */
  audioUrl(track: Track): string
  /** Адрес картинки обложки или null: тогда рисованная. Должен быть своим origin (из него берётся цвет). */
  coverUrl(track: Track): string | null
  loadWave(id: string): Promise<Uint8Array | null>
  /** Нет: посчитанная волна живёт только до перезагрузки. */
  saveWave?(id: string, bytes: Uint8Array): Promise<unknown>
}

export type PlayerState = {
  tracks: Track[]
  currentId: string | null
  queue: string[]
  from: string
  playing: boolean
  shuffle: boolean
  repeat: boolean
  volume: number
  rate: number
  look: 'line' | 'bars'
  glow: number
  timer: number
  error: string
}

export const RATES = [0.75, 1, 1.25, 1.5]
const TIMERS = [0, 15, 30, 60]
const STORE = 'player'
export const ALL_MUSIC = 'Вся музыка'

export const mmss = (s: number) => {
  const t = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

type Options = { audio?: () => HTMLAudioElement; storage?: Pick<Storage, 'getItem' | 'setItem'> }

const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && v >= min && v <= max ? v : fallback)
const session = () => (typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null)

export function createEngine(source: PlayerSource, tracks: Track[], options: Options = {}) {
  let state: PlayerState = { tracks, currentId: null, queue: [], from: ALL_MUSIC, playing: false, shuffle: false, repeat: false, volume: 0.8, rate: 1, look: 'line', glow: 1, timer: 0, error: '' }
  let au: HTMLAudioElement | null = null
  // Позиция, которую поставим, когда браузер прочитает файл (после перезагрузки и при перемотке до этого).
  let pending: number | null = null
  let forced: string[] = [] // «играть следующим»: идут первыми даже при «вперемешку»
  let sleep: ReturnType<typeof setTimeout> | undefined
  let saved = 0
  const listeners = new Set<() => void>()
  const frames = new Set<() => void>()
  const waves = new Map<string, Wave | null>()

  const storage = () => options.storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
  const track = (id = state.currentId) => state.tracks.find((t) => t.id === id)
  const tick = () => frames.forEach((f) => f())
  const update = (patch: Partial<PlayerState>) => {
    state = { ...state, ...patch }
    listeners.forEach((f) => f())
  }
  const loaded = () => !!au?.src
  const time = () => pending ?? (loaded() ? au!.currentTime : 0)
  const duration = () => (loaded() && Number.isFinite(au!.duration) && au!.duration > 0 ? au!.duration : (track()?.duration ?? 0))

  const save = () => {
    const { currentId: id, queue, from, shuffle, repeat, volume: vol, rate, look, glow } = state
    saved = time()
    try {
      storage()?.setItem(STORE, JSON.stringify({ id, t: saved, queue, from, shuffle, repeat, vol, rate, look, glow }))
    } catch {} // приватный режим или переполнено
  }

  const position = () => {
    const d = duration()
    if (!loaded() || !d) return
    try {
      session()?.setPositionState({ duration: d, playbackRate: state.rate, position: Math.min(time(), d) })
    } catch {}
  }

  async function announce(t: Track) {
    const media = session()
    if (!media || typeof MediaMetadata === 'undefined') return
    const meta = (src?: string) =>
      new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: src ? [{ src, sizes: t.cover ? '800x800' : '512x512' }] : [] })
    media.metadata = meta(source.coverUrl(t) ?? undefined)
    const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => void (au?.paused && toggle())],
      ['pause', () => au?.pause()],
      ['nexttrack', () => step(1)],
      ['previoustrack', () => step(-1)],
      ['seekto', (e) => seek(e.seekTime ?? 0)],
      ['seekbackward', (e) => seek(time() - (e.seekOffset ?? 10))],
      ['seekforward', (e) => seek(time() + (e.seekOffset ?? 10))],
    ]
    for (const [action, handler] of actions) {
      try {
        media.setActionHandler(action, handler)
      } catch {} // действие не поддерживается
    }
    if (source.coverUrl(t)) return
    const png = await drawnPng(artNumber(t.id)).catch(() => undefined)
    if (png && state.currentId === t.id) media.metadata = meta(png)
  }

  // Волна: готовая с сервера, иначе считаем из файла при первом воспроизведении и сохраняем.
  async function wave(t: Track) {
    if (waves.has(t.id)) return
    waves.set(t.id, null)
    try {
      let bytes = t.hasWave ? await source.loadWave(t.id) : null
      if (!bytes) {
        if (t.size > MAX_ANALYZE_BYTES || typeof OfflineAudioContext === 'undefined') return
        bytes = await computeWave(source.audioUrl(t))
        await source.saveWave?.(t.id, bytes)
      }
      waves.set(t.id, decodeWave(bytes))
      tick()
    } catch {
      waves.delete(t.id) // попробуем в следующий раз
    }
  }

  function element() {
    if (au) return au
    au = options.audio ? options.audio() : new Audio()
    au.preload = 'metadata'
    au.volume = state.volume
    au.addEventListener('play', () => {
      update({ playing: true, error: '' })
      const s = session()
      if (s) s.playbackState = 'playing'
      const t = track()
      if (t) void wave(t)
    })
    au.addEventListener('pause', () => {
      update({ playing: false })
      const s = session()
      if (s) s.playbackState = 'paused'
      if (loaded()) save()
    })
    au.addEventListener('loadedmetadata', () => {
      au!.playbackRate = state.rate
      if (pending !== null) au!.currentTime = pending
      pending = null
      position()
      tick()
    })
    au.addEventListener('timeupdate', () => {
      if (Math.abs(time() - saved) >= 3) save()
      tick()
    })
    au.addEventListener('seeked', () => {
      position()
      tick()
    })
    au.addEventListener('ended', () => step(1, true))
    au.addEventListener('error', () => {
      if (loaded()) update({ playing: false, error: 'Этот файл браузер не смог открыть.' })
    })
    return au
  }

  const start = () =>
    void element()
      .play()
      ?.catch((e: Error) => {
        if (e.name === 'NotAllowedError') update({ error: 'Нажмите ещё раз, браузер не дал включить звук.' })
      })

  function load(id: string, at = 0) {
    const t = track(id)
    if (!t) return
    const a = element()
    pending = at || null
    update({ currentId: id, error: '' })
    a.defaultPlaybackRate = state.rate
    a.src = source.audioUrl(t)
    start()
    save()
    void announce(t)
    tick()
  }

  function toggle() {
    const id = state.currentId
    if (!id) return
    // После сбоя (истёк временный адрес) открываем файл заново с того же места.
    if (!loaded() || au!.error) return load(id, time())
    if (au!.paused) start()
    else au!.pause()
  }

  function seek(seconds: number) {
    if (!state.currentId) return
    const to = Math.max(0, Math.min(seconds, duration() || seconds))
    if (loaded() && au!.readyState > 0) au!.currentTime = to
    else pending = to
    save()
    tick()
  }

  const rewind = () => {
    au!.currentTime = 0
    tick()
  }

  const ids = () => (state.queue.length ? state.queue : state.tracks.map((t) => t.id))

  function step(d: 1 | -1, auto = false) {
    if (d < 0 && time() > 4) return seek(0)
    if (auto && state.repeat && loaded()) {
      rewind()
      return start()
    }
    const list = ids()
    if (d > 0 && forced.length) return load(forced.shift()!)
    if (!list.length) return
    let k = list.indexOf(state.currentId ?? '')
    if (state.shuffle && list.length > 1) {
      let r
      do r = Math.floor(Math.random() * list.length)
      while (r === k)
      k = r
    } else k = (k + d + list.length) % list.length
    load(list[k])
  }

  // Что играет дальше, по порядку.
  function upcoming() {
    const list = ids()
    const k = list.indexOf(state.currentId ?? '')
    return [...list.slice(k + 1), ...list.slice(0, Math.max(k, 0))]
  }

  function halt() {
    clearTimeout(sleep)
    if (au) {
      au.pause()
      au.removeAttribute('src')
      au.load()
    }
    pending = null
  }

  return {
    source,
    snapshot: () => state,
    subscribe(f: () => void) {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    // Время и волна рисуются мимо состояния React.
    frame(f: () => void) {
      frames.add(f)
      return () => void frames.delete(f)
    },
    time,
    duration,
    wave: () => waves.get(state.currentId ?? '') ?? null,
    track,
    /** Перерисовать время и волну (перемотка пальцем). */
    redraw: tick,
    toggle,
    step,
    seek,
    seekBy: (seconds: number) => seek(time() + seconds),
    upcoming,

    // Выбрать трек из списка. Тот же трек: пауза и продолжение.
    play(id: string, queue?: string[], from?: string) {
      update({ queue: queue ?? state.queue, from: from ?? state.from })
      if (queue) forced = []
      if (id === state.currentId && loaded()) return toggle()
      load(id)
    },

    set(patch: Partial<Pick<PlayerState, 'shuffle' | 'repeat' | 'volume' | 'rate' | 'look' | 'glow'>>) {
      update(patch)
      if (au) {
        au.volume = state.volume
        au.playbackRate = au.defaultPlaybackRate = state.rate
      }
      save()
      position()
      tick()
    },

    playNext(id: string) {
      if (!state.currentId || id === state.currentId) return
      const list = ids().filter((x) => x !== id)
      list.splice(list.indexOf(state.currentId) + 1, 0, id)
      forced = [id, ...forced.filter((x) => x !== id)]
      update({ queue: list })
      save()
    },

    moveUp(id: string) {
      const list = [...ids()]
      const k = list.indexOf(id)
      if (k < 0) return
      const p = (k - 1 + list.length) % list.length
      ;[list[k], list[p]] = [list[p], list[k]]
      update({ queue: list })
      save()
    },

    dequeue(id: string) {
      forced = forced.filter((x) => x !== id)
      update({ queue: ids().filter((x) => x !== id) })
      save()
    },

    cycleTimer() {
      const timer = TIMERS[(TIMERS.indexOf(state.timer) + 1) % TIMERS.length]
      clearTimeout(sleep)
      if (timer)
        sleep = setTimeout(() => {
          au?.pause()
          update({ timer: 0 })
        }, timer * 60_000)
      update({ timer })
      return timer
    },

    // Новый список с сервера: удалённое уходит из очереди, удалённый текущий трек останавливается.
    setLibrary(next: Track[]) {
      const alive = new Set(next.map((t) => t.id))
      const gone = !!state.currentId && !alive.has(state.currentId)
      if (gone) {
        halt()
        const media = session()
        if (media) media.metadata = null
      }
      forced = forced.filter((id) => alive.has(id))
      update({ tracks: next, queue: state.queue.filter((id) => alive.has(id)), ...(gone ? { currentId: null, playing: false } : {}) })
      if (gone) save()
    },

    // После перезагрузки: трек, позиция и настройки на месте, музыка сама не включается.
    restore() {
      if (state.currentId) return
      let v: Record<string, unknown> = {}
      try {
        v = JSON.parse(storage()?.getItem(STORE) ?? '{}') ?? {}
      } catch {}
      const t = state.tracks.find((x) => x.id === v.id)
      pending = t ? num(v.t, 0, 86_400, 0) : null
      update({
        volume: num(v.vol, 0, 1, state.volume),
        rate: RATES.includes(v.rate as number) ? (v.rate as number) : 1,
        glow: num(v.glow, 0, 1.6, 1),
        look: v.look === 'bars' ? 'bars' : 'line',
        shuffle: v.shuffle === true,
        repeat: v.repeat === true,
        ...(t && {
          currentId: t.id,
          from: typeof v.from === 'string' ? v.from : ALL_MUSIC,
          queue: Array.isArray(v.queue) ? v.queue.filter((id): id is string => state.tracks.some((x) => x.id === id)) : [],
        }),
      })
      if (t?.hasWave) void wave(t)
      tick()
    },

    // Позиция перед уходом со страницы.
    save: () => void (state.currentId && save()),

    // Выход из кабинета: тишина и чистая Media Session. Ядро после этого можно запустить снова.
    destroy() {
      if (state.currentId) save()
      pending = loaded() ? time() : pending
      const keep = pending
      halt()
      pending = keep
      au = null
      update({ playing: false, timer: 0 })
      const media = session()
      if (media) media.metadata = null
    },
  }
}

export type Engine = ReturnType<typeof createEngine>
