'use client'

import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react'
import type { Track } from '@/lib/music/types'
import { artNumber, colorOf, LIME, neon, onLight } from './art'
import type { Engine, PlayerSource } from './engine'
import { bars, draftPeaks, flat, levels, line } from './wave-draw'

export function useMedia(query: string) {
  return useSyncExternalStore(
    (change) => {
      const m = matchMedia(query)
      m.addEventListener('change', change)
      return () => m.removeEventListener('change', change)
    },
    () => matchMedia(query).matches,
    () => false,
  )
}

export const useCalm = () => useMedia('(prefers-reduced-motion: reduce)')

// Цвет неона: из рисованной обложки, у загруженной насыщенный цвет картинки.
export function useNeon(track: Track | undefined, source: PlayerSource) {
  const src = track ? source.coverUrl(track) : null
  const [found, setFound] = useState<{ src: string; color: string } | null>(null)
  useEffect(() => {
    let live = true
    if (src) colorOf(src).then((color) => live && setFound({ src, color }), () => {})
    return () => void (live = false)
  }, [src])
  if (!track) return LIME
  if (!src) return neon(artNumber(track.id))
  return found?.src === src ? found.color : LIME
}

// Время мимо состояния React: fn пишет прямо в DOM.
export function useFrame(engine: Engine, fn: () => void) {
  useEffect(() => {
    fn()
    const a = engine.frame(fn)
    const b = engine.subscribe(fn)
    return () => {
      a()
      b()
    }
  })
}

type Wave = {
  engine: Engine
  canvas: RefObject<HTMLCanvasElement | null>
  color: string
  /** false: холст не виден, не рисуем. */
  active: boolean
  kind: 'mini' | 'full'
  /** Позиция 0..1 под пальцем во время перемотки. */
  seek?: RefObject<number | null>
}

// Кадры идут только пока играет или волна ещё выпрямляется; в скрытой вкладке и на паузе холст стоит.
export function useWaveCanvas({ engine, canvas, color, active, kind, seek }: Wave) {
  const calm = useCalm()
  useEffect(() => {
    const cv = canvas.current
    if (!cv || !active) return
    const L = flat()
    let raf = 0
    let last = 0
    const draw = () => {
      const s = engine.snapshot()
      const track = engine.track()
      if (!track) return
      const d = engine.duration()
      const scene = { pos: seek?.current ?? (d ? Math.min(1, engine.time() / d) : 0), color, glow: s.glow, calm, levels: L }
      if (kind === 'mini') {
        if (document.documentElement.dataset.theme === 'light') scene.color = onLight(color)
        line(cv, scene, 8, 5, getComputedStyle(cv).getPropertyValue('--line-strong'))
      }
      else if (s.look === 'line') line(cv, scene, 20, 15, 'rgba(255,255,255,.34)')
      else bars(cv, scene, engine.wave()?.peaks ?? draftPeaks(artNumber(track.id)))
    }
    const loop = (t: number) => {
      raf = 0
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0
      last = t
      const playing = engine.snapshot().playing
      levels(L, dt, engine.wave(), engine.time(), playing, calm)
      draw()
      if (playing || L.on > 0.004) wake()
      else last = 0
    }
    const wake = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(loop)
    }
    const offs = [engine.subscribe(wake), engine.frame(wake)]
    const size = new ResizeObserver(wake)
    size.observe(cv)
    const theme = new MutationObserver(wake)
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    const visible = () => {
      last = 0
      wake()
    }
    document.addEventListener('visibilitychange', visible)
    wake()
    return () => {
      offs.forEach((off) => off())
      size.disconnect()
      theme.disconnect()
      document.removeEventListener('visibilitychange', visible)
      cancelAnimationFrame(raf)
    }
  }, [engine, canvas, color, active, kind, seek, calm])
}
