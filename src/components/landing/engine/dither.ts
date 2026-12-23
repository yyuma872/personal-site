import { bayer } from './math'

// Растр-узор в карточках: волна, пропущенная через матрицу Байера. mode: 1 — пейзаж, 2 — столбики, 3 — волна.
const LOOK = [['#1B34FF', '#F1F1EE'], ['#1B34FF', '#fff'], ['#050509', '#1B34FF'], ['#1B34FF', '#0A1590']]

export function drawDither(canvas: HTMLCanvasElement, mode: number, time: number) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const step = width > 700 ? 6 : 5
  const w = Math.ceil(width / step)
  const h = Math.ceil(height / step)
  if (!w) return
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const g = canvas.getContext('2d')!
  const [bg, fg] = LOOK[mode]
  g.clearRect(0, 0, w, h)
  if (mode !== 2) {
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
  }
  g.fillStyle = fg
  const t = time / 2600
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w
      const v = y / h
      let z: number
      if (mode === 1) {
        const hill = 0.52 + 0.16 * Math.sin(u * 5 + t * 0.4) + 0.07 * Math.sin(u * 13)
        const sun = Math.hypot(u - 0.68, ((v - 0.26) * h) / w)
        z = v > hill ? 0.95 - (v - hill) * 1.1 : sun < 0.13 ? 1 : 0.18 - v * 0.2
      } else if (mode === 2) {
        z = v > 1 - (0.25 + 0.55 * Math.abs(Math.sin(Math.floor(u * 14) * 1.7 + t))) ? 0.72 : 0.06
      } else {
        z = 0.5 + 0.5 * Math.sin(u * 7 + Math.sin(v * 5 + t) * 1.6 + t + v * 3) * Math.cos(v * 4 - t * 0.7 + u * 2)
      }
      if (z > bayer(x, y)) g.fillRect(x, y, 1, 1)
    }
  }
}
