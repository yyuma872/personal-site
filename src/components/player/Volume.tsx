'use client'

import { useState, type CSSProperties } from 'react'
import { usePlayer } from './PlayerProvider'

// iPhone не даёт менять громкость из браузера: там ползунок не показываем.
function canSetVolume() {
  if (typeof document === 'undefined') return false
  const a = document.createElement('audio')
  a.volume = 0.5
  return a.volume === 0.5
}

export function Volume({ icons }: { icons?: [React.ReactNode, React.ReactNode] }) {
  const { engine, state } = usePlayer()
  const [ok] = useState(canSetVolume)
  if (!ok) return null
  return (
    <div className="pl-volume">
      {icons?.[0]}
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={state.volume}
        aria-label="Громкость"
        style={{ '--v': `${state.volume * 100}%` } as CSSProperties}
        onChange={(e) => engine.set({ volume: Number(e.target.value) })}
      />
      {icons?.[1]}
    </div>
  )
}
