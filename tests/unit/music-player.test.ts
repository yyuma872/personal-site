import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Track } from '@/lib/music/types'
import { neon, onLight, vivid } from '@/components/player/art'
import { createEngine, mmss, type PlayerSource } from '@/components/player/engine'
import { hotkey } from '@/components/player/keys'

// Поддельный audio: только то, чем пользуется ядро плеера.
class FakeAudio extends EventTarget {
  src = ''
  currentTime = 0
  duration = NaN
  paused = true
  volume = 1
  playbackRate = 1
  defaultPlaybackRate = 1
  readyState = 0
  preload = ''
  play = vi.fn(async () => {
    this.paused = false
    this.dispatchEvent(new Event('play'))
  })
  pause = vi.fn(() => {
    if (this.paused) return
    this.paused = true
    this.dispatchEvent(new Event('pause'))
  })
  load = vi.fn()
  removeAttribute() {
    this.src = ''
  }
  meta(duration = 100) {
    this.duration = duration
    this.readyState = 1
    this.dispatchEvent(new Event('loadedmetadata'))
  }
}

const track = (id: string, more: Partial<Track> = {}): Track => ({
  id, title: `Трек ${id}`, artist: 'Я', album: '', duration: 100, size: 1000, mime: 'audio/wav',
  cover: false, hasWave: false, source: 'web', createdAt: new Date(0), updatedAt: new Date(0), ...more,
})
const source: PlayerSource = { audioUrl: (t) => `/a/${t.id}`, coverUrl: () => null, loadWave: async () => null }

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

function make(ids = ['a', 'b', 'c'], storage = memory()) {
  const audios: FakeAudio[] = []
  const engine = createEngine(source, ids.map((id) => track(id)), {
    audio: () => {
      const a = new FakeAudio()
      audios.push(a)
      return a as unknown as HTMLAudioElement
    },
    storage,
  })
  return { engine, audios, storage, au: () => audios.at(-1)! }
}

describe('очередь и переключение', () => {
  it('играет выбранный трек, дальше идёт по очереди и по кругу', () => {
    const { engine, au } = make()
    engine.play('b', ['a', 'b', 'c'], 'Вся музыка')
    expect(au().src).toBe('/a/b')
    expect(engine.snapshot()).toMatchObject({ currentId: 'b', playing: true, from: 'Вся музыка' })
    engine.step(1)
    engine.step(1)
    expect(engine.snapshot().currentId).toBe('a')
  })

  it('«назад» после 4 секунд начинает трек сначала, иначе предыдущий', () => {
    const { engine, au } = make()
    engine.play('b')
    au().meta()
    au().currentTime = 10
    engine.step(-1)
    expect(au().currentTime).toBe(0)
    expect(engine.snapshot().currentId).toBe('b')
    engine.step(-1)
    expect(engine.snapshot().currentId).toBe('a')
  })

  it('повтор оставляет тот же трек только когда он доиграл сам', () => {
    const { engine, au } = make()
    engine.play('a')
    engine.set({ repeat: true })
    au().dispatchEvent(new Event('ended'))
    expect(engine.snapshot().currentId).toBe('a')
    engine.step(1)
    expect(engine.snapshot().currentId).toBe('b')
  })

  it('вперемешку не выбирает тот же трек', () => {
    const { engine } = make()
    engine.play('a')
    engine.set({ shuffle: true })
    for (let i = 0; i < 20; i++) {
      const was = engine.snapshot().currentId
      engine.step(1)
      expect(engine.snapshot().currentId).not.toBe(was)
    }
  })

  it('«играть следующим» действует и при «вперемешку»', () => {
    const { engine } = make(['a', 'b', 'c', 'd', 'e'])
    engine.play('a')
    engine.set({ shuffle: true })
    engine.playNext('d')
    engine.step(1)
    expect(engine.snapshot().currentId).toBe('d')
  })

  it('порядок очереди: выше и убрать', () => {
    const { engine } = make(['a', 'b', 'c', 'd'])
    engine.play('a')
    expect(engine.upcoming()).toEqual(['b', 'c', 'd'])
    engine.moveUp('d')
    expect(engine.upcoming()).toEqual(['b', 'd', 'c'])
    engine.dequeue('b')
    expect(engine.upcoming()).toEqual(['d', 'c'])
  })

  it('после сбоя (истёк адрес) «играть» открывает файл заново с того же места', () => {
    const { engine, au } = make()
    engine.play('a')
    au().meta()
    au().currentTime = 30
    au().pause()
    Object.assign(au(), { error: { code: 2 } })
    au().src = '/a/old'
    engine.toggle()
    expect(au().src).toBe('/a/a')
    au().meta()
    expect(au().currentTime).toBe(30)
  })

  it('удалённый из библиотеки текущий трек останавливается и пропадает из очереди', () => {
    const { engine, au } = make()
    engine.play('a')
    engine.setLibrary([track('b'), track('c')])
    expect(au().paused).toBe(true)
    expect(au().src).toBe('')
    expect(engine.snapshot().currentId).toBeNull()
    expect(engine.snapshot().queue).not.toContain('a')
  })
})

describe('память браузера', () => {
  it('после перезагрузки помнит трек, позицию, громкость и вид волны, но не играет', () => {
    const storage = memory()
    const first = make(undefined, storage)
    first.engine.play('b', ['b', 'c'], 'Дорога')
    first.au().meta()
    first.engine.seek(42)
    first.engine.set({ volume: 0.3, look: 'bars' })
    first.engine.destroy()

    const next = make(undefined, storage)
    next.engine.restore()
    expect(next.audios).toHaveLength(0)
    expect(next.engine.snapshot()).toMatchObject({ currentId: 'b', playing: false, volume: 0.3, look: 'bars', from: 'Дорога', queue: ['b', 'c'] })
    expect(next.engine.time()).toBe(42)
    next.engine.toggle()
    expect(next.au().volume).toBe(0.3)
    next.au().meta()
    expect(next.au().currentTime).toBe(42)
  })

  it('мусор в хранилище и чужой трек не ломают плеер', () => {
    for (const raw of ['{', 'null', '{"id":"zz","t":5,"vol":9,"look":"x"}']) {
      const storage = memory()
      storage.setItem('player', raw)
      const { engine } = make(undefined, storage)
      engine.restore()
      expect(engine.snapshot()).toMatchObject({ currentId: null, look: 'line' })
      expect(engine.snapshot().volume).toBeLessThanOrEqual(1)
    }
  })
})

describe('таймер сна и остановка', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('таймер переключается по кругу и ставит паузу', () => {
    const { engine, au } = make()
    engine.play('a')
    expect(engine.cycleTimer()).toBe(15)
    vi.advanceTimersByTime(15 * 60_000)
    expect(au().paused).toBe(true)
    expect(engine.snapshot().timer).toBe(0)
    expect([engine.cycleTimer(), engine.cycleTimer(), engine.cycleTimer(), engine.cycleTimer()]).toEqual([15, 30, 60, 0])
  })

  it('destroy останавливает звук (выход из кабинета)', () => {
    const { engine, au } = make()
    engine.play('a')
    engine.destroy()
    expect(au().paused).toBe(true)
    expect(au().src).toBe('')
  })
})

describe('мелочи', () => {
  it('время', () => {
    expect([mmss(0), mmss(65.9), mmss(NaN), mmss(3600)]).toEqual(['0:00', '1:05', '0:00', '60:00'])
  })

  it('клавиши плеера', () => {
    const key = (code: string, more = {}) => hotkey({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more })
    expect([key('Space'), key('ArrowRight'), key('ArrowLeft'), key('KeyN'), key('KeyP'), key('KeyA')]).toEqual(['toggle', 'forward', 'back', 'next', 'prev', null])
    expect(key('KeyP', { ctrlKey: true })).toBeNull()
    expect(key('KeyN', { metaKey: true })).toBeNull()
  })

  it('на светлой теме светлый неон притемняется, тёмный остаётся', () => {
    expect(onLight('#FFD60A')).toBe('#806b05')
    expect(onLight('#2457FF')).toBe('#2457FF')
  })

  it('цвет волны: насыщенный цвет картинки, для серой запасной синий', () => {
    const px = (...rgb: number[][]) => new Uint8ClampedArray(rgb.flatMap((c) => [...c, 255]))
    expect(vivid(px([120, 120, 120], [255, 60, 0], [10, 10, 10]))).toBe('#ff3c00')
    expect(vivid(px([120, 120, 120], [255, 255, 255]))).toBe('#3A55FF')
    // Тёмный насыщенный цвет осветляется, чтобы линию было видно на тёмном фоне.
    expect(vivid(px([0, 0, 120]))).toBe('#0000ff')
    for (let n = 0; n < 8; n++) expect(neon(n)).toMatch(/^#[0-9A-F]{6}$/i)
  })
})
