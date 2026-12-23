import { fitCanvas } from '@/components/landing/engine/canvas'
import { clamp, createRandom, mix, smooth } from '@/components/landing/engine/math'
import { raster, type Cell } from '@/components/landing/engine/shapes'
import type { World } from '@/components/landing/engine/world'
import { ART } from './art'
import type { Rect } from './fit'

// Фигура из квадратиков: собирается, перестраивается в другую, расступается перед курсором.
// box возвращает место фигуры на холсте (в CSS-пикселях) или null, если места нет.
export function createFigure(canvas: HTMLCanvasElement, world: World, box: (width: number, height: number) => Rect | null) {
  const random = createRandom(7 + Math.floor(Math.random() * 1000))
  let from: Cell[] | null = null
  let to: Cell[] = []
  let started = 0
  let count = 0
  let dirty = true
  let seen = false
  let size = ''
  const seeds: [number, number, number][] = []

  function set(name: string, now = performance.now()) {
    const cells = raster(72, 48, ART[name]).map(([x, y, a]): Cell => [x - 36, y - 24, a])
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[cells[i], cells[j]] = [cells[j], cells[i]]
    }
    from = to.length ? to : null
    to = cells
    count = Math.max(to.length, from ? from.length : 0)
    while (seeds.length < count) seeds.push([Math.random(), Math.random() * 6.28, 0.5 + Math.random()])
    started = now
    dirty = true
    canvas.dataset.art = name
  }

  function draw(t: number) {
    const rect = canvas.getBoundingClientRect()
    if (rect.bottom < -40 || rect.top > innerHeight + 40 || !rect.width) return
    if (!seen) {
      seen = true
      started = t
    }
    const e = world.calm ? 1 : (t - started) / 1300
    const { pointer } = world
    const hot = pointer.force > 0.02 && pointer.x > rect.left - 90 && pointer.x < rect.right + 90 && pointer.y > rect.top - 90 && pointer.y < rect.bottom + 90
    const next = `${canvas.clientWidth}x${canvas.clientHeight}`
    if (e > 1.1 && !hot && !dirty && next === size) return
    dirty = hot || e <= 1.1
    size = next
    const [g, width, height] = fitCanvas(canvas)
    g.clearRect(0, 0, width, height)
    const place = box(width, height)
    if (!place) return
    const cell = place.width / 72
    const cx = place.x + place.width / 2
    const cy = place.y + place.height / 2
    const side = cell * 0.82
    const scale = width / rect.width
    g.fillStyle = '#fff'
    const mx = (pointer.x - rect.left) * scale
    const my = (pointer.y - rect.top) * scale
    const reach = (cell * 9) ** 2
    for (let n = 0; n < count; n++) {
      const b = to[n % to.length]
      const [delay, angle, radius] = seeds[n]
      const m = smooth(clamp(e * 1.6 - delay * 0.6))
      let x: number
      let y: number
      let alpha = b[2]
      if (from) {
        const a = from[n % from.length]
        const arc = Math.sin(m * Math.PI) * cell * 9 * radius
        x = mix(a[0], b[0], m) * cell + Math.cos(angle) * arc
        y = mix(a[1], b[1], m) * cell + Math.sin(angle) * arc
      } else {
        if (n >= to.length) break
        const away = (1 - m) * cell * 26 * radius
        x = b[0] * cell + Math.cos(angle) * away
        y = b[1] * cell + Math.sin(angle) * away
        alpha *= m
      }
      x += cx
      y += cy
      if (hot) {
        const dx = x - mx
        const dy = y - my
        const d = dx * dx + dy * dy
        if (d < reach) {
          const push = (1 - d / reach) ** 2 * cell * 4.5 * pointer.force
          const l = Math.sqrt(d) || 1
          x += (dx / l) * push
          y += (dy / l) * push
        }
      }
      g.globalAlpha = alpha
      g.fillRect(x, y, side, side)
    }
    g.globalAlpha = 1
  }

  // Место фигуры могло измениться при тех же размерах холста.
  const touch = () => {
    dirty = true
  }

  return { set, draw, touch, canvas }
}

export type Figure = ReturnType<typeof createFigure>
