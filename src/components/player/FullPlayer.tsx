'use client'

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { Cover } from './Cover'
import { mmss, RATES } from './engine'
import { useCalm, useFrame, useMedia, useNeon, useWaveCanvas } from './hooks'
import { Icon } from './Icon'
import { usePlayer } from './PlayerProvider'
import { Queue } from './Queue'
import { Volume } from './Volume'

const DRAWER = 'cubic-bezier(.32,.72,0,1)'
const OUT = 'cubic-bezier(.23,1,.32,1)'

export function FullPlayer({ compact, origin }: { compact?: boolean; origin: RefObject<DOMRect | null> }) {
  const { engine, state, open, closeFull, say, send, sending, sendNote } = usePlayer()
  const track = engine.track()
  const narrow = useMedia('(max-width: 760px)')
  const calm = useCalm()
  const color = useNeon(track, engine.source)
  const root = useRef<HTMLElement>(null)
  const art = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const t0 = useRef<HTMLSpanElement>(null)
  const t1 = useRef<HTMLSpanElement>(null)
  const seek = useRef<number | null>(null)
  const [queue, setQueue] = useState(false)
  const [settings, setSettings] = useState(false)
  useWaveCanvas({ engine, canvas, color, active: open, kind: 'full', seek })

  const times = () => {
    const d = engine.duration()
    const t = seek.current !== null ? seek.current * d : engine.time()
    if (t0.current) t0.current.textContent = mmss(t)
    if (t1.current) t1.current.textContent = `−${mmss(d - t)}`
    canvas.current?.setAttribute('aria-valuemax', String(Math.round(d)))
    canvas.current?.setAttribute('aria-valuenow', String(Math.round(t)))
    canvas.current?.setAttribute('aria-valuetext', `${mmss(t)} из ${mmss(d)}`)
  }
  useFrame(engine, times)

  if (!open && (queue || settings)) {
    setQueue(false)
    setSettings(false)
  }

  // Открытие: фокус в плеер, обложка вырастает из мини-плеера вместе с выезжающим листом.
  useLayoutEffect(() => {
    if (!open) return
    const f = root.current!
    f.focus({ preventScroll: true })
    const from = origin.current
    if (calm || !from) return
    const to = art.current!.getBoundingClientRect()
    const sheet = f.getBoundingClientRect()
    const dx = from.left - (to.left - sheet.left)
    const dy = from.top - (to.top - sheet.top) - f.offsetHeight
    art.current!.animate(
      [{ transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }],
      { duration: 550, easing: DRAWER },
    )
  }, [open, calm, origin])

  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (queue || settings) {
        setQueue(false)
        setSettings(false)
        root.current?.focus({ preventScroll: true })
      } else closeFull()
    }
    const scroll = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    addEventListener('keydown', esc)
    return () => {
      document.documentElement.style.overflow = scroll
      removeEventListener('keydown', esc)
    }
  }, [open, queue, settings, closeFull])

  // Перемотка: пальцем по волне и с клавиатуры.
  const scrub = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button) return
    const cv = e.currentTarget
    const at = (x: number) => {
      const r = cv.getBoundingClientRect()
      seek.current = Math.max(0, Math.min(1, (x - r.left - 20) / (r.width - 40)))
      engine.redraw()
    }
    cv.setPointerCapture(e.pointerId)
    const move = (v: PointerEvent) => at(v.clientX)
    const up = () => {
      cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerup', up)
      cv.removeEventListener('pointercancel', up)
      const p = seek.current!
      seek.current = null
      engine.seek(p * engine.duration())
    }
    cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up)
    cv.addEventListener('pointercancel', up)
    at(e.clientX)
  }

  // Жесты сцены: вниз свернуть, вбок следующий или предыдущий.
  const swipe = (e: ReactPointerEvent) => {
    if (e.button || (e.target as HTMLElement).closest('button')) return
    const f = root.current!
    const a = art.current!
    const { clientX: x, clientY: y } = e
    let dx = 0
    let dy = 0
    let axis: 'x' | 'y' | null = null
    const move = (v: PointerEvent) => {
      dx = v.clientX - x
      dy = v.clientY - y
      axis ??= Math.hypot(dx, dy) > 8 ? (Math.abs(dx) > Math.abs(dy) ? 'x' : 'y') : null
      if (axis === 'y') {
        f.classList.add('drag')
        f.style.translate = `0 ${Math.max(0, dy)}px`
      }
      if (axis === 'x') a.style.translate = `${dx * 0.7}px 0`
    }
    const up = () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      f.classList.remove('drag')
      const was = a.style.translate
      a.style.translate = ''
      if (axis === 'y') {
        void f.offsetTop
        f.style.translate = ''
        if (dy > 110) closeFull()
      }
      if (axis !== 'x') return
      if (Math.abs(dx) > 80) {
        engine.step(dx < 0 ? 1 : -1)
        if (!calm) a.animate([{ translate: `${-Math.sign(dx) * 120}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 320, easing: OUT })
      } else a.animate([{ translate: was }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' })
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  }

  if (!track) return null
  const tool = 'pl-ic'
  return (
    <section
      ref={root}
      className={`pl-full${compact || narrow ? ' ph' : ''}${open ? ' on' : ''}${state.playing ? ' is-playing' : ''}`}
      style={{ '--c': color } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label="Сейчас играет"
      data-player-full=""
      tabIndex={-1}
      inert={!open}
    >
      <div className="pl-bg" aria-hidden="true">
        <Cover track={track} source={engine.source} />
      </div>
      <div className="pl-card">
        <div className="pl-top">
          <button type="button" className="pl-ic" aria-label="Свернуть" onClick={closeFull}>
            <Icon name="close" />
          </button>
          <span className="pl-from">
            <span className="pl-sub pl-cut">Сейчас играет · {state.from}</span>
            {sendNote && <span className="pl-sub pl-note">{sendNote}</span>}
          </span>
          {send ? (
            <button type="button" className="pl-ic" aria-label="Отправить в чат" title="Отправить в чат" disabled={sending} onClick={() => send(track.id)}>
              <Icon name="send" />
            </button>
          ) : (
            <span className="pl-gap" />
          )}
        </div>
        <div className="pl-stage" onPointerDown={swipe}>
          <div className="pl-artw" ref={art}>
            <Cover track={track} source={engine.source} className="pl-art" />
          </div>
          <div className="pl-name">
            <h2>{track.title}</h2>
            <p>{track.artist}</p>
          </div>
        </div>
        <div className="pl-seek">
          <canvas
            ref={canvas}
            className="pl-wave"
            role="slider"
            tabIndex={0}
            aria-label="Перемотка"
            aria-valuemin={0}
            aria-valuenow={0}
            onPointerDown={scrub}
            onKeyDown={(e) => {
              const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]
              if (d) engine.seekBy(d)
              else if (e.key === 'Home') engine.seek(0)
              else return
              e.preventDefault()
            }}
          />
          <div className="pl-times">
            <span className="pl-num" ref={t0} data-time="" />
            <span className="pl-num" ref={t1} />
          </div>
        </div>
        <div className="pl-deck">
          <button type="button" className={tool} aria-label="Вперемешку" aria-pressed={state.shuffle} onClick={() => engine.set({ shuffle: !state.shuffle })}>
            <Icon name="shuffle" />
          </button>
          <button type="button" className={tool} aria-label="Предыдущий" onClick={() => engine.step(-1)}>
            <Icon name="prev" size={26} />
          </button>
          <button type="button" className="pl-play" aria-label={state.playing ? 'Пауза' : 'Играть'} onClick={() => engine.toggle()}>
            <Icon name={state.playing ? 'pause' : 'play'} size={32} />
          </button>
          <button type="button" className={tool} aria-label="Следующий" onClick={() => engine.step(1)}>
            <Icon name="next" size={26} />
          </button>
          <button
            type="button"
            className={tool}
            aria-label="Повтор"
            aria-pressed={state.repeat}
            onClick={() => {
              engine.set({ repeat: !state.repeat })
              say(state.repeat ? 'Повтор выключен' : 'Повтор трека включён')
            }}
          >
            <Icon name="repeat" />
          </button>
        </div>
        <div className="pl-tools">
          <button type="button" className={tool} aria-label="Очередь" title="Очередь" aria-expanded={queue} onClick={() => setQueue(!queue)}>
            <Icon name="queue" />
          </button>
          <button
            type="button"
            className={tool}
            aria-label={state.timer ? `Таймер сна: ${state.timer} мин` : 'Таймер сна'}
            title="Таймер сна"
            aria-pressed={!!state.timer}
            onClick={() => {
              const t = engine.cycleTimer()
              say(t ? `Музыка остановится через ${t} мин` : 'Таймер сна выключен')
            }}
          >
            <Icon name="timer" />
            {!!state.timer && <small>{state.timer}</small>}
          </button>
          <button type="button" className={tool} aria-label="Вид: волна или столбики" title="Волна или столбики" onClick={() => engine.set({ look: state.look === 'line' ? 'bars' : 'line' })}>
            <Icon name={state.look === 'line' ? 'bars' : 'look'} />
          </button>
          <button type="button" className={tool} aria-label="Настройки плеера" title="Настройки" aria-expanded={settings} onClick={() => setSettings(!settings)}>
            <Icon name="set" />
          </button>
        </div>
        <Volume icons={[<Icon key="0" name="v0" size={20} />, <Icon key="1" name="v1" size={20} />]} />
        {settings && (
          <div className="pl-set">
            <div>
              <span className="pl-sub">Скорость</span>
              <div className="pl-rates" role="group" aria-label="Скорость">
                {RATES.map((r) => (
                  <button type="button" key={r} aria-pressed={state.rate === r} onClick={() => engine.set({ rate: r })}>
                    {r}×
                  </button>
                ))}
              </div>
            </div>
            <label>
              <span className="pl-sub">Сила свечения</span>
              <input type="range" min={0} max={1.6} step={0.05} value={state.glow} style={{ '--v': `${(state.glow / 1.6) * 100}%` } as CSSProperties} onChange={(e) => engine.set({ glow: Number(e.target.value) })} />
            </label>
          </div>
        )}
      </div>
      <Queue on={queue} onClose={() => setQueue(false)} />
    </section>
  )
}
