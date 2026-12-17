'use client'

import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'

// Холст частиц. Грузится только на клиенте (next/dynamic, ssr: false, см. Scene.tsx); three.js — отдельным чанком.
// data-gl: ok — частицы рисуются; off — WebGL нет, виден текстовый DEPLOY из разметки сервера.
export default function ParticleWordmark() {
  const reduce = !!useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    let alive = true
    let handle: { dispose(): void } | null = null
    const fallback = () => {
      host.dataset.gl = 'off'
      document.documentElement.dataset.particles = 'off'
    }
    import('./engine')
      .then(({ createParticles }) => createParticles(host, { reduce }))
      .then((h) => {
        if (!h) return fallback()
        if (!alive) return h.dispose()
        handle = h
      })
      .catch(fallback)
    return () => {
      alive = false
      handle?.dispose()
    }
  }, [reduce])
  return <div className="particles" ref={ref} data-scene-particles="" />
}
