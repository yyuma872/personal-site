import { trackPointer } from '@/components/landing/engine/pointer'
import type { World } from '@/components/landing/engine/world'
import { createDune } from './dune'
import { createFigure, type Figure } from './figure'
import type { Rect } from './fit'
import { heroBox, placeHero } from './hero'

// Общее для внутренних страниц: один rAF-цикл, фигуры на холстах .fg и рельеф на .dn. Рисуется только видимое.
export type Frame = (t: number) => void
export type Stage = {
  root: HTMLElement
  world: World
  signal: AbortSignal
  figure: (canvas: HTMLCanvasElement) => Figure | undefined
  find: <T extends Element = HTMLElement>(s: string) => T | null
  all: <T extends Element = HTMLElement>(s: string) => T[]
}
export type Init = (stage: Stage) => Frame | void

// Доли холста, в которых стоит фигура не в шапке: в карточке опыта и в документе крупнее, на обложке мельче.
const inside = (canvas: HTMLElement) => (width: number, height: number): Rect => {
  const k = canvas.closest('.job, .dh') ? 0.94 : null
  const cell = Math.min((width * (k ?? 0.72)) / 72, (height * (k ?? 0.66)) / 48)
  return { x: width / 2 - 36 * cell, y: height / 2 - 24 * cell, width: 72 * cell, height: 48 * cell }
}

export function startStage(root: HTMLElement, init?: Init) {
  const controller = new AbortController()
  const { signal } = controller
  const world: World = { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, pointer: { x: -1e4, y: -1e4, on: 0, force: 0 }, progress: 0, pan: 0, flood: 0 }
  const all = <T extends Element = HTMLElement>(s: string) => [...root.querySelectorAll<T>(s)]
  const find = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)
  trackPointer(world.pointer, signal)

  const heroes = all('.ph')
  heroes.forEach(placeHero)
  const figures = all<HTMLCanvasElement>('canvas.fg').map((canvas) => {
    const figure = createFigure(canvas, world, canvas.classList.contains('big') ? heroBox(canvas) : inside(canvas))
    figure.set(canvas.dataset.art!)
    return figure
  })
  const dunes = all<HTMLCanvasElement>('canvas.dn').map((canvas) => {
    const ball = canvas.dataset.ball !== undefined
    const big = canvas.dataset.big !== undefined
    return createDune(canvas, world.calm, { seed: Number(canvas.dataset.seed) || 0, ball, step: ball ? 4 : big ? 0 : 5, scale: ball ? 1 / 26 : big ? 0 : 1 / 34, fps: big ? 80 : 140 })
  })

  const extra = init?.({ root, world, signal, all, find, figure: (canvas) => figures.find((f) => f.canvas === canvas) })

  const place = () => {
    if (signal.aborted) return
    heroes.forEach(placeHero)
    figures.forEach((f) => f.touch())
  }
  addEventListener('resize', place, { signal })
  document.fonts.ready.then(place)

  let frame = 0
  function loop(t: number) {
    world.pointer.force += (world.pointer.on - world.pointer.force) * 0.12
    extra?.(t)
    for (const draw of dunes) draw(t)
    for (const figure of figures) figure.draw(t)
    frame = requestAnimationFrame(loop)
  }
  const resume = () => {
    cancelAnimationFrame(frame)
    frame = 0
    if (!document.hidden && !signal.aborted) frame = requestAnimationFrame(loop)
  }
  document.addEventListener('visibilitychange', resume, { signal })
  root.dataset.live = 'on'
  resume()

  return () => {
    controller.abort()
    cancelAnimationFrame(frame)
    delete root.dataset.live
  }
}
