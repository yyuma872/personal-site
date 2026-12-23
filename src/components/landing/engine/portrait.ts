import { fitCanvas } from './canvas'
import { clamp, createRandom, smooth } from './math'
import { repel } from './pointer'
import type { World } from './world'

type Dot = [x: number, y: number, size: number, color: number, delay: number, angle: number]

// Условный портрет: объём головы и плеч по свету сбоку, черты лица мягкими тенями.
function silhouette(g: CanvasRenderingContext2D, c: number, r: number) {
  const image = g.createImageData(c, r)
  const A = c * 0.158
  const cx = c * 0.5
  const cy = r * 0.37
  const B = r * 0.225
  const G = (x: number, y: number, a: number, b: number) => Math.exp(-((x * x) / a / a + (y * y) / b / b))
  const L = [-0.62, -0.38, 0.69]
  const light = (nx: number, ny: number) => {
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
    return Math.max(0, nx * L[0] + ny * L[1] + nz * L[2])
  }
  for (let y = 0; y < r; y++) {
    for (let x = 0; x < c; x++) {
      let z = 0
      const jaw = 1 - 0.3 * clamp((y - cy) / B) ** 1.6
      const u = (x - cx) / (A * jaw)
      const v = (y - cy) / B
      // плечи и воротник
      const sy = (y - r * 0.7) / (r * 0.3)
      const half = c * (0.1 + 0.36 * Math.sqrt(clamp((sy + 0.16) * 1.25)))
      const sx = (x - cx) / half
      if (y > r * 0.7 - r * 0.03 && Math.abs(sx) < 1) {
        z = 0.1 + 0.5 * light(sx * 0.92, -0.35 + sy * 0.3)
        const collar = Math.abs(Math.abs(x - cx) - (y - r * 0.67) * 0.62)
        if (y > r * 0.67 && collar < 1.3 && y < r * 0.86) z = 0.95
      }
      // шея
      if (y > cy + B * 0.6 && y < r * 0.75 && Math.abs(x - cx) < A * 0.56) {
        const n = (x - cx) / (A * 0.56)
        z = 0.1 + 0.42 * light(n * 0.95, 0.3) * (1 - 0.6 * G((y - cy - B) / B, 0, 0.16, 1))
      }
      const ear = Math.hypot((Math.abs(x - cx) - A * 1.0) / (A * 0.16), (y - cy - B * 0.04) / (B * 0.17))
      if (ear < 1) z = x < cx ? 0.62 : 0.12
      // лицо
      if (u * u + v * v < 1) {
        z = 0.08 + 0.95 * light(u * 0.96, v * 0.9)
        z *= 1 - 0.62 * G(u + 0.38, v + 0.07, 0.17, 0.075) - 0.62 * G(u - 0.38, v + 0.07, 0.17, 0.075)
        z *= 1 - 0.4 * G(u + 0.38, v + 0.24, 0.24, 0.035) - 0.4 * G(u - 0.38, v + 0.24, 0.24, 0.035)
        z *= 1 - 0.5 * G(u - 0.13, v - 0.14, 0.09, 0.2)
        z += 0.16 * G(u + 0.05, v - 0.1, 0.05, 0.2)
        z *= 1 - 0.55 * G(u, v - 0.33, 0.13, 0.035) - 0.6 * G(u, v - 0.52, 0.27, 0.035)
        z *= 1 - 0.3 * G(u, v - 0.66, 0.2, 0.05)
      }
      // волосы
      const hu = (x - cx) / (A * 1.12)
      const hv = (y - cy + B * 0.14) / (B * 1.03)
      const edge = -0.44 + 0.2 * Math.sin(u * 2.3 + 0.9) - 0.1 * u * u
      if (hu * hu + hv * hv < 1 && (v < edge || (Math.abs(u) > 0.93 && v < -0.02))) {
        const strand = 0.5 + 0.5 * Math.sin(u * 17 + v * 7)
        z = 0.05 + 0.5 * light(hu, hv) * (0.35 + 0.65 * strand)
      }
      const i = (y * c + x) * 4
      image.data[i] = image.data[i + 1] = image.data[i + 2] = clamp(z) * 255
      image.data[i + 3] = 255
    }
  }
  g.putImageData(image, 0, 0)
}

export function createPortrait(canvas: HTMLCanvasElement, world: World) {
  let dots: Dot[] = []
  let ring: [number, number, number] = [0, 0, 0]

  function build() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width) return
    const phone = width <= 820
    const rows = phone ? 92 : 112
    const cell = (height * (phone ? 0.78 : 0.98)) / rows
    const cols = Math.round(rows * 0.92)
    const off = document.createElement('canvas')
    off.width = cols
    off.height = rows
    const g = off.getContext('2d', { willReadFrequently: true })!
    g.fillStyle = '#000'
    g.fillRect(0, 0, cols, rows)
    silhouette(g, cols, rows)
    const data = g.getImageData(0, 0, cols, rows).data
    const x0 = width * (phone ? 0.5 : 0.72) - (cols * cell) / 2
    const y0 = height * 0.02
    const random = createRandom(11)
    dots = []
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4
        const z = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255
        const edge = Math.min(1, Math.min(x, cols - 1 - x) / 9)
        if (z * edge > 0.075) dots.push([x0 + x * cell, y0 + y * cell, cell * (0.24 + 0.68 * Math.sqrt(z)), z > 0.55 ? 0 : z > 0.24 ? 1 : 2, random(), random() * 6.28])
      }
    }
    ring = [width * (phone ? 0.5 : 0.72), y0 + rows * 0.36 * cell, rows * 0.25 * cell]
  }

  function draw(t: number) {
    const [g, width, height] = fitCanvas(canvas, 1.5)
    g.clearRect(0, 0, width, height)
    const rect = canvas.getBoundingClientRect()
    const k = world.calm ? 1 : smooth(clamp((innerHeight - rect.top) / (innerHeight * 0.95)))
    const [bx, by, br] = ring
    g.strokeStyle = 'rgba(255,255,255,.3)'
    g.lineWidth = 1
    g.beginPath()
    g.arc(bx, by, br, 0, 7)
    g.moveTo(bx, 0)
    g.lineTo(bx, height)
    g.moveTo(0, by)
    g.lineTo(width, by)
    g.moveTo(0, by + br)
    g.lineTo(width, by + br)
    g.stroke()
    const colors = ['#fff', '#2f49ff', '#0d1fb8']
    const mx = world.pointer.x - rect.left
    const my = world.pointer.y - rect.top
    for (let c = 0; c < 3; c++) {
      g.fillStyle = colors[c]
      for (const [px, py, size, color, delay, angle] of dots) {
        if (color !== c) continue
        const m = smooth(clamp(k * 1.6 - delay * 0.6))
        const z = (1 - m) * width * 0.35
        const x = px + Math.cos(angle) * z
        const y = py + Math.sin(angle) * z
        const s = size * (world.calm ? 1 : 1 + 0.08 * Math.sin(t / 800 + px * 0.02))
        const [dx, dy] = repel(world.pointer, x, y, mx, my, 9000, 36)
        g.fillRect(x + dx, y + dy, s, s)
      }
    }
  }

  return { canvas, build, draw }
}
