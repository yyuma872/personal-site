import { bayer, clamp, smooth } from './math'
import type { World } from './world'

// Рельеф синей планеты: пиксельный растр, свет слева сверху. Клетки сетки загораются сами и под курсором.
export const COLORS = [[6, 13, 104], [14, 30, 184], [27, 52, 255], [52, 82, 255]]

// Высота рельефа в точке: те же волны для фона главной и обложек страниц.
export function terrain(u: number, v: number, T: number) {
  const a = u + 0.7 * Math.sin(v * 1.3 + T) + 0.35 * Math.sin(v * 2.7 - T * 0.7)
  const b = v + 0.7 * Math.sin(u * 1.1 - T * 0.8) + 0.3 * Math.sin(u * 2.9 + T * 0.6)
  return Math.sin(a * 1.7 + b * 0.6) + 0.55 * Math.sin(b * 2.3 - a * 0.9) + 0.22 * Math.sin(a * 4.1 + b * 3.3)
}
type Lit = { x: number; y: number; t: number; auto: boolean }

export function createRelief(root: HTMLElement, canvas: HTMLCanvasElement, world: World, index: number) {
  let cells: Lit[] = []
  let image: ImageData | null = null
  let heights = new Float32Array(0)
  let next = 0

  function draw(t: number) {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const step = width > 820 ? 6 : 5
    if (!width || !height) return
    const w = Math.ceil(width / step)
    const h = Math.ceil(height / step)
    const cs = Math.max(10, Math.round(clamp(width * 0.06, 55, 96) / step))
    root.style.setProperty('--c', `${cs * step}px`)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      image = null
    }
    const g = canvas.getContext('2d')!
    if (!image) {
      image = g.createImageData(w, h)
      heights = new Float32Array((w + 1) * (h + 1))
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255
    }
    const T = t / 9000
    const scale = width > 820 ? 1 / 58 : 1 / 40
    const offset = index ? 7 : (scrollY / step) * 0.05 * scale
    const hh = heights
    const d = image.data
    const shift = index ? 0 : Math.round(world.pan * w * 0.8)
    for (let y = 0; y <= h; y++) {
      for (let x = 0; x <= w; x++) hh[y * (w + 1) + x] = terrain((x + shift) * scale, y * scale + offset, T)
    }

    const rect = canvas.getBoundingClientRect()
    const gx = Math.ceil(w / cs)
    const gy = Math.ceil(h / cs)
    const light = (x: number, y: number, auto: boolean) => {
      const cell = cells.find((c) => c.x === x && c.y === y)
      if (!cell) cells.push({ x, y, t, auto })
      else if (!cell.auto) cell.t = Math.max(cell.t, t - 600)
    }
    if (!world.calm && t > next) {
      next = t + 420
      light(Math.floor(Math.random() * gx + shift / cs), Math.floor(Math.random() * gy), true)
    }
    const { pointer } = world
    if (pointer.on && pointer.force > 0.3 && matchMedia('(hover:hover)').matches) {
      const x = Math.floor(((pointer.x - rect.left) / step + shift) / cs)
      const y = Math.floor((pointer.y - rect.top) / step / cs)
      if (x >= 0 && y >= 0 && y < gy) light(x, y, false)
    }
    const life = (c: Lit) => (c.auto ? 3200 : 1500)
    cells = cells.filter((c) => t - c.t < life(c))
    const lit = new Map(cells.map((c) => [c.y * 999 + c.x, [Math.sin(Math.PI * clamp(((t - c.t) / life(c)) * 0.94 + 0.06)), c.auto] as const]))

    for (let y = 0; y < h; y++) {
      const fade = index ? smooth(clamp((y * step - 90) / 260)) : 1
      for (let x = 0; x < w; x++) {
        const n = y * (w + 1) + x
        const slope = (hh[n + w + 2] - hh[n]) / scale
        const vx = x / w - 0.5
        const vy = y / h - 0.5
        const edge = Math.max(0, vx * vx * 1.5 + (index ? Math.max(0, vy) * 1.1 : vy * vy * 2.1) - 0.12) * 1.9
        const z = clamp(2 + (slope * -0.46 - 0.1 - edge) * fade, 0, 2.4)
        const threshold = bayer(x, y)
        let level = Math.floor(z)
        if (z - level > threshold) level++
        let color = COLORS[Math.min(level, 3)]
        const m = lit.size ? lit.get(Math.floor(y / cs) * 999 + Math.floor((x + shift) / cs)) : undefined
        if (m && m[0] * (m[1] ? 0.8 : 0.95) > threshold) color = level > 1 ? COLORS[0] : COLORS[2]
        const i = (y * w + x) * 4
        d[i] = color[0]
        d[i + 1] = color[1]
        d[i + 2] = color[2]
      }
    }
    g.putImageData(image, 0, 0)
  }

  // Первый рельеф виден сразу, остальные ждут своего экрана.
  return { canvas, index, on: !index, draw }
}
