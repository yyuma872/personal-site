'use client'

import Link from 'next/link'
import type { WidgetSize } from '@/lib/dashboard/layout'
import { Cover } from '@/components/player/Cover'
import { ALL_MUSIC } from '@/components/player/engine'
import { Icon } from '@/components/player/Icon'
import { usePlayer } from '@/components/player/PlayerProvider'

// Блок «Плеер» на главной: текущий трек, а до выбора самый новый.
export function PlayerWidget({ size }: { size: WidgetSize }) {
  const { engine, state } = usePlayer()
  const track = engine.track() ?? state.tracks[0]
  if (!track)
    return (
      <div className={`pl-w is-empty ${size}`}>
        <h2 className="w-title">{size === 'S' ? 'Музыка' : 'Музыки пока нет'}</h2>
        <Link className="btn btn-primary btn-sm" href="/dashboard/music">
          {size === 'S' ? 'Добавить' : 'Добавить музыку'}
        </Link>
      </div>
    )
  const play = () => (state.currentId ? engine.toggle() : engine.play(track.id, state.tracks.map((t) => t.id), ALL_MUSIC))
  const playing = state.playing
  const button = (
    <button type="button" className="pl-play" aria-label={playing ? 'Пауза' : 'Играть'} onClick={play}>
      <Icon name={playing ? 'pause' : 'play'} />
    </button>
  )
  return (
    <div className={`pl-w ${size}`} data-player-widget="">
      <h2 className="sr-only">Плеер: {track.title}</h2>
      <Cover track={track} source={engine.source} />
      {size === 'S' ? (
        button
      ) : (
        <div className="pl-meta">
          <b className="pl-cut">{track.title}</b>
          <span className="pl-sub pl-cut">{track.artist}</span>
          <div className="pl-ctl">
            <button type="button" className="pl-ic" aria-label="Предыдущий" onClick={() => engine.step(-1)}>
              <Icon name="prev" />
            </button>
            {button}
            <button type="button" className="pl-ic" aria-label="Следующий" onClick={() => engine.step(1)}>
              <Icon name="next" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
