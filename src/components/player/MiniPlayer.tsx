'use client'

import { useRef } from 'react'
import { Cover } from './Cover'
import { mmss } from './engine'
import { useFrame, useNeon, useWaveCanvas } from './hooks'
import { Icon } from './Icon'
import { usePlayer } from './PlayerProvider'
import { Volume } from './Volume'

export function MiniPlayer() {
  const { engine, state, open, openFull } = usePlayer()
  const track = engine.track()
  const canvas = useRef<HTMLCanvasElement>(null)
  const time = useRef<HTMLSpanElement>(null)
  const color = useNeon(track, engine.source)
  useWaveCanvas({ engine, canvas, color, active: !open, kind: 'mini' })
  useFrame(engine, () => {
    if (time.current) time.current.textContent = mmss(engine.time())
  })
  if (!track) return null
  return (
    <div className={`pl-mini${open ? ' is-away' : ''}`} role="region" aria-label="Плеер" data-mini="" inert={open}>
      <button type="button" className="pl-open" aria-label="Открыть плеер на весь экран" onClick={(e) => openFull(e.currentTarget.querySelector('.pl-cover'))}>
        <Cover track={track} source={engine.source} />
        <span className="pl-names">
          <b className="pl-cut">{track.title}</b>
          <span className="pl-sub pl-cut">{track.artist}</span>
        </span>
      </button>
      <div className="pl-ctl">
        <button type="button" className="pl-ic pl-wide" aria-label="Предыдущий" onClick={() => engine.step(-1)}>
          <Icon name="prev" />
        </button>
        <button type="button" className="pl-play" aria-label={state.playing ? 'Пауза' : 'Играть'} onClick={() => engine.toggle()}>
          <Icon name={state.playing ? 'pause' : 'play'} />
        </button>
        <button type="button" className="pl-ic" aria-label="Следующий" onClick={() => engine.step(1)}>
          <Icon name="next" />
        </button>
      </div>
      <div className="pl-right">
        <span className="pl-num" ref={time} data-time="" />
        <Volume />
      </div>
      <canvas ref={canvas} className="pl-line" aria-hidden="true" />
    </div>
  )
}
