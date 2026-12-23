'use client'

import { useEffect, useRef } from 'react'
import { Cover } from './Cover'
import { Icon } from './Icon'
import { usePlayer } from './PlayerProvider'

export function Queue({ on, onClose }: { on: boolean; onClose: () => void }) {
  const { engine, state } = usePlayer()
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (on) close.current?.focus({ preventScroll: true })
  }, [on])
  const next = on ? engine.upcoming() : []
  return (
    <aside className={`pl-queue${on ? ' on' : ''}`} aria-label="Очередь" inert={!on}>
      <div className="pl-top">
        <h3>Дальше</h3>
        <button ref={close} type="button" className="pl-ic" aria-label="Закрыть очередь" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      {state.shuffle && <p className="pl-sub">Включено «вперемешку»: порядок случайный.</p>}
      {on && !next.length && <p className="pl-empty">Очередь пуста.</p>}
      <ul>
        {next.map((id, i) => {
          const t = engine.track(id)
          if (!t) return null
          return (
            <li className="pl-q" key={id}>
              <Cover track={t} source={engine.source} />
              <button type="button" className="pl-t" onClick={() => engine.play(id)}>
                <b className="pl-cut">{t.title}</b>
                <span className="pl-sub pl-cut">{t.artist}</span>
              </button>
              <button type="button" className="pl-ic" aria-label={`Выше: ${t.title}`} disabled={!i} onClick={() => engine.moveUp(id)}>
                <Icon name="up" />
              </button>
              <button type="button" className="pl-ic" aria-label={`Убрать из очереди: ${t.title}`} onClick={() => engine.dequeue(id)}>
                <Icon name="x" size={18} />
              </button>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
