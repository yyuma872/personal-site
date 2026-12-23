import { mix } from './math'

export type Box = { left: number; right: number; top: number; bottom: number }
type Point = [x: number, y: number, leg: number]
export type JetPath = { points: Point[]; lengths: number[]; total: number; midY: number; phone: boolean }

const STEPS = 40

// Замкнутый сплайн Катмулла–Рома: петли над словом, затем волна сквозь буквы слева направо.
export function buildJetPath(width: number, height: number, word: Box): JetPath {
  const phone = width <= 820
  const low = phone ? 44 : 34
  const high = word.top - (phone ? 30 : 40)
  const midY = (low + high) / 2
  const half = Math.max(24, (high - low) / 2)
  const cx = width / 2
  const reach = phone ? width * 0.36 : width * 0.3
  const wordY = (word.top + word.bottom) / 2
  const wordH = word.bottom - word.top
  const wordHalf = (word.right - word.left) / 2
  const sky = (x: number, y: number) => [cx + x * reach, midY + y * half]
  const through = (x: number, y: number) => [cx + x * wordHalf, wordY + y * wordH]
  const knots = [
    sky(-0.65, 0.25), sky(-0.05, -0.75), sky(0.8, -0.35), sky(0.62, 0.6), sky(0.05, 0.35), sky(-0.55, -0.55), sky(-1, 0.1),
    through(-1.02, -0.35), through(-0.66, 0.34), through(-0.3, -0.3), through(0.06, 0.4), through(0.42, -0.2), through(0.78, 0.3), through(1.0, -0.75),
    sky(0.72, -0.5), sky(0.1, 0.2),
  ]
  const n = knots.length
  const points: Point[] = []
  for (let i = 0; i < n; i++) {
    const [p, q, s, e] = [knots[(i + n - 1) % n], knots[i], knots[(i + 1) % n], knots[(i + 2) % n]]
    for (let j = 0; j < STEPS; j++) {
      const u = j / STEPS
      const at = (k: number) => 0.5 * (2 * q[k] + (s[k] - p[k]) * u + (2 * p[k] - 5 * q[k] + 4 * s[k] - e[k]) * u * u + (3 * q[k] - p[k] - 3 * s[k] + e[k]) * u * u * u)
      points.push([at(0), at(1), i + u])
    }
  }
  const lengths = [0]
  for (let i = 1; i <= points.length; i++) {
    const a = points[i - 1]
    const b = points[i % points.length]
    lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]))
  }
  return { points, lengths, total: lengths[lengths.length - 1], midY, phone }
}

// Точка на расстоянии distance от начала пути (по кругу): x, y и номер участка.
export function jetPointAt({ points, lengths, total }: JetPath, distance: number): Point {
  const d = ((distance % total) + total) % total
  let a = 0
  let b = lengths.length - 1
  while (b - a > 1) {
    const c = (a + b) >> 1
    if (lengths[c] <= d) a = c
    else b = c
  }
  const u = (d - lengths[a]) / (lengths[b] - lengths[a] || 1)
  const p = points[a]
  const s = points[b % points.length]
  return [mix(p[0], s[0], u), mix(p[1], s[1], u), p[2]]
}
