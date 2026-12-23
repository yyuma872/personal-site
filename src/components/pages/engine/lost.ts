import { fitCanvas } from '@/components/landing/engine/canvas'
import { createJet } from '@/components/landing/engine/jet'
import type { Box } from '@/components/landing/engine/jet-path'
import { clamp, smooth } from '@/components/landing/engine/math'
import { repel } from '@/components/landing/engine/pointer'
import { raster } from '@/components/landing/engine/shapes'
import type { Init } from './stage'

// 404: те же квадратики и тот же самолётик, что над DEPLOY.
type Point = [x: number, y: number, alpha: number, delay: number, angle: number]

export const initLost: Init = ({ root, world, signal, find }) => {
  const canvas = find<HTMLCanvasElement>('#n404')!
  const family = getComputedStyle(root).getPropertyValue('--font-roboto-flex') || '"Roboto Flex"'
  let jet = createJet(world)
  let points: Point[] = []
  let box: Box = { left: 0, right: 0, top: 0, bottom: 0 }
  let cell = 0
  let size = ''
  let started = 0
  let ready = false
  const font = document.fonts.load(`900 40px ${family.split(',')[0]}`, '404').catch(() => {})
  Promise.race([font, new Promise((r) => setTimeout(r, 2500))]).then(() => {
    ready = !signal.aborted
  })

  function build(width: number, height: number, t: number) {
    const phone = width <= 820
    const cols = phone ? 64 : 104
    const rows = Math.round(cols * 0.36)
    cell = (width * (phone ? 0.9 : 0.6)) / cols
    const x0 = (width - cols * cell) / 2 + (phone ? 0 : 40)
    const y0 = height * (phone ? 0.37 : 0.4) - (rows * cell) / 2
    const cells = raster(cols, rows, (g) => {
      const setup = (s: number) => {
        g.font = `900 ${s}px ${family}`
        try {
          g.fontStretch = 'ultra-expanded'
        } catch {}
      }
      setup(100)
      setup(((100 * cols) / g.measureText('404').width) * 0.98)
      g.textAlign = 'center'
      g.textBaseline = 'alphabetic'
      g.fillText('404', cols / 2, rows - 1)
    })
    points = cells.map(([x, y, a]) => [x0 + x * cell, y0 + y * cell, a, Math.random(), Math.random() * 6.28])
    box = { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 }
    for (const [x, y] of points) box = { left: Math.min(box.left, x), right: Math.max(box.right, x), top: Math.min(box.top, y), bottom: Math.max(box.bottom, y) }
    jet = createJet(world)
    started = t
    canvas.dataset.particles = String(points.length)
  }

  return (t) => {
    if (!ready) return
    const [g, width, height] = fitCanvas(canvas)
    if (!width) return
    const next = `${width}x${height}`
    if (next !== size) {
      size = next
      build(width, height, t)
    }
    g.clearRect(0, 0, width, height)
    g.fillStyle = '#fff'
    jet.step(t, width, height, box)
    const flight = jet.state
    if (flight.on && !flight.front) jet.draw(g, width, height)
    const e = world.calm ? 9 : (t - started) / 1400
    points.forEach(([px, py, alpha, delay, angle], n) => {
      const m = smooth(clamp(e * 1.6 - delay * 0.6))
      const away = (1 - m) * width * 0.3
      let x = px + Math.cos(angle) * away
      let y = py + Math.sin(angle) * away
      if (!world.calm && m >= 1 && flight.on) {
        const [dx, dy] = jet.gust(n, points.length, x, y, delay + 0.4)
        x += dx
        y += dy
      }
      const [dx, dy] = repel(world.pointer, x, y, world.pointer.x, world.pointer.y, 13000, 46)
      g.globalAlpha = alpha * m
      g.fillRect(x + dx, y + dy, cell * 0.82, cell * 0.82)
    })
    g.globalAlpha = 1
    if (flight.on && flight.front) jet.draw(g, width, height)
  }
}
