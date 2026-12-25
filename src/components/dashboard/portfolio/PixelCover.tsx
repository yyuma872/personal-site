'use client'

import { useEffect, useRef } from 'react'
import { fitCanvas } from '@/components/landing/engine/canvas'
import { raster } from '@/components/landing/engine/shapes'
import { ART } from '@/components/pages/engine/art'
import { createDune } from '@/components/pages/engine/dune'

// Обложка-рисунок та же, что на сайте, но неподвижная: в списке её видно мельком.
export function PixelCover({ art, seed }: { art: string; seed: number }) {
  const ground = useRef<HTMLCanvasElement>(null)
  const figure = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = figure.current!
    const small = canvas.clientWidth < 160
    const dune = createDune(ground.current!, true, { seed, ball: false, step: small ? 2 : 4, scale: small ? 1 / 22 : 1 / 40, fps: 0 })
    const cells = raster(72, 48, ART[art])
    const paint = () => {
      dune(1)
      const [g, width, height] = fitCanvas(canvas)
      const cell = Math.min((width * 0.74) / 72, (height * 0.74) / 48)
      g.clearRect(0, 0, width, height)
      g.fillStyle = '#fff'
      for (const [x, y, alpha] of cells) {
        g.globalAlpha = alpha
        g.fillRect(width / 2 + (x - 36) * cell, height / 2 + (y - 24) * cell, cell * 0.86, cell * 0.86)
      }
    }
    // Рельеф рисуется только на экране, поэтому красим при появлении и при смене размера.
    const seen = new IntersectionObserver(([entry]) => entry.isIntersecting && paint())
    const sized = new ResizeObserver(paint)
    seen.observe(canvas)
    sized.observe(canvas)
    return () => {
      seen.disconnect()
      sized.disconnect()
    }
  }, [art, seed])
  return (
    <span className="cov" aria-hidden="true">
      <canvas ref={ground} />
      <canvas ref={figure} />
    </span>
  )
}
