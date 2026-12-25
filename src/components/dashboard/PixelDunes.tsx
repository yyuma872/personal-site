'use client'

import { useEffect, useRef } from 'react'
import { bayer, clamp } from '@/components/landing/engine/math'

// Поверхность синей планеты, как на сайте: пиксельный растр, свет слева сверху. Только украшение.
const COLORS = [[6, 13, 104], [14, 30, 184], [27, 52, 255], [52, 82, 255]]
const FRAME = 90 // мс между кадрами: рельеф плывёт медленно, чаще не нужно

function paint(canvas: HTMLCanvasElement, t: number) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const step = width > 700 ? 6 : 5
  const w = Math.ceil(width / step)
  const h = Math.ceil(height / step)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const g = canvas.getContext('2d')!
  const image = g.createImageData(w, h)
  const T = t / 9000
  const scale = width > 700 ? 1 / 46 : 1 / 34
  const surface = (x: number, y: number) => {
    const u = x * scale + 3
    const v = y * scale + 5
    const a = u + 0.7 * Math.sin(v * 1.3 + T) + 0.35 * Math.sin(v * 2.7 - T * 0.7)
    const b = v + 0.7 * Math.sin(u * 1.1 - T * 0.8) + 0.3 * Math.sin(u * 2.9 + T * 0.6)
    return Math.sin(a * 1.7 + b * 0.6) + 0.55 * Math.sin(b * 2.3 - a * 0.9) + 0.22 * Math.sin(a * 4.1 + b * 3.3)
  }
  const row = w + 1
  const heights = new Float32Array(row * (h + 1))
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) heights[y * row + x] = surface(x, y)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const slope = (heights[(y + 1) * row + x + 1] - heights[y * row + x]) / scale
      // слева темнее: там текст
      const z = clamp(1.9 - slope * 0.46 - Math.max(0, 0.55 - x / w) * 1.3, 0, 2.4)
      const level = Math.floor(z) + (z - Math.floor(z) > bayer(x, y) ? 1 : 0)
      const color = COLORS[Math.min(level, 3)]
      image.data.set([color[0], color[1], color[2], 255], (y * w + x) * 4)
    }
  }
  g.putImageData(image, 0, 0)
}

export function PixelDunes() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let last = -FRAME
    let visible = true
    const loop = (t: number) => {
      if (t - last >= FRAME) {
        last = t
        paint(canvas, t)
      }
      raf = visible && !calm ? requestAnimationFrame(loop) : 0
    }
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible && !raf) raf = requestAnimationFrame(loop)
    })
    const sized = new ResizeObserver(() => paint(canvas, calm ? 20_000 : performance.now()))
    seen.observe(canvas)
    sized.observe(canvas)
    return () => {
      cancelAnimationFrame(raf)
      seen.disconnect()
      sized.disconnect()
    }
  }, [])
  return <canvas ref={ref} className="dunes" aria-hidden="true" />
}
