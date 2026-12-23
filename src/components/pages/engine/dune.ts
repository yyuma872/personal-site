import { BAYER, clamp } from '@/components/landing/engine/math'
import { COLORS, terrain } from '@/components/landing/engine/relief'

// Тот же пиксельный рельеф, что на главной, для обложек и шапок. ball — планета в резюме.
type Options = { seed: number; ball: boolean; step: number; scale: number; fps: number }

export function createDune(canvas: HTMLCanvasElement, calm: boolean, o: Options) {
  let image: ImageData | null = null
  let heights = new Float32Array(0)
  let last = -1e9
  let drawn = ''

  return (t: number) => {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const next = `${width}x${height}`
    if (!width || (t - last < o.fps && next === drawn) || (calm && last > 0 && next === drawn)) return
    const rect = canvas.getBoundingClientRect()
    if (rect.bottom < -20 || rect.top > innerHeight + 20) return
    last = t
    drawn = next
    const step = o.step || (width > 820 ? 6 : 5)
    const w = Math.ceil(width / step)
    const h = Math.ceil(height / step)
    if (!image || image.width !== w || image.height !== h) {
      canvas.width = w
      canvas.height = h
      image = canvas.getContext('2d')!.createImageData(w, h)
      heights = new Float32Array((w + 1) * (h + 1))
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255
    }
    const T = (calm ? 2 : t / 9000) + o.seed
    const scale = o.scale || (width > 820 ? 1 / 58 : 1 / 40)
    const offset = o.seed * 7.3
    const d = image.data
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) heights[y * (w + 1) + x] = terrain(x * scale + offset, y * scale + offset * 0.6, T)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const n = y * (w + 1) + x
        const slope = (heights[n + w + 2] - heights[n]) / scale
        const vx = x / w - 0.5
        const vy = y / h - 0.5
        let z = 2 + slope * -0.46 - 0.1 - Math.max(0, vx * vx * 1.5 + vy * vy * 2.1 - 0.12) * 1.9
        if (o.ball) {
          const q = Math.hypot(vx, vy) * 2
          z = q > 1 ? -9 : 2.3 + slope * -0.4 - Math.max(0, vx * 1.5 + vy * 1.7 + q * q * 0.75 - 0.1) * 1.9
        }
        z = clamp(z, o.ball ? -9 : 0, 2.4)
        const i = (y * w + x) * 4
        if (z <= -8) {
          d[i + 3] = 0
          continue
        }
        z = Math.max(0, z)
        const threshold = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16
        let level = Math.floor(z)
        if (z - level > threshold) level++
        const color = COLORS[Math.min(level, 3)]
        d[i] = color[0]
        d[i + 1] = color[1]
        d[i + 2] = color[2]
        d[i + 3] = 255
      }
    }
    canvas.getContext('2d')!.putImageData(image, 0, 0)
  }
}
