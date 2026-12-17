'use client'

import dynamic from 'next/dynamic'

const ParticleWordmark = dynamic(() => import('./ParticleWordmark'), { ssr: false })

// Слой частиц: фиксирован на весь экран, поэтому подгрузка холста не сдвигает вёрстку.
// data-scene-state (hero | cloud | hidden | reassemble) обновляет движок при скролле.
export function Scene() {
  return (
    <div className="scene" aria-hidden="true" data-scene-state="hero">
      <ParticleWordmark />
    </div>
  )
}
