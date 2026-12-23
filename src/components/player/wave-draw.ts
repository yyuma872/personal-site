import type { Wave } from '@/lib/music/wave'
import { WAVE_FPS } from '@/lib/music/wave'

// Рисование волны из прототипа design/mockups/15-player.html (line, bars, levels). Значения волны 0..255.
export type Levels = { lo: number; mi: number; hi: number; on: number; ph: number }
export const flat = (): Levels => ({ lo: 0, mi: 0, hi: 0, on: 0, ph: 0 })

export function levels(L: Levels, dt: number, wave: Wave | null, time: number, playing: boolean, calm: boolean) {
  const i = Math.floor(time * WAVE_FPS)
  for (const k of ['lo', 'mi', 'hi'] as const) {
    const v = playing && wave ? (wave[k][Math.min(i, wave[k].length - 1)] || 0) / 255 : 0
    L[k] += (v - L[k]) * Math.min(1, dt * (v > L[k] ? 14 : 5))
  }
  L.on += ((playing ? 1 : 0) - L.on) * Math.min(1, dt * 5)
  if (!calm) L.ph += dt * (2.2 + L.mi * 2.4) * L.on
}

function fit(cv: HTMLCanvasElement) {
  const k = Math.min(devicePixelRatio || 1, 2)
  const W = cv.clientWidth
  const H = cv.clientHeight
  const g = cv.getContext('2d')!
  if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) {
    cv.width = Math.round(W * k)
    cv.height = Math.round(H * k)
  }
  g.setTransform(k, 0, 0, k, 0, 0)
  g.clearRect(0, 0, W, H)
  return { g, W, H }
}

export type Scene = { pos: number; color: string; glow: number; calm: boolean; levels: Levels }

// Неоновая волна: высоту даёт бас, рябь дают верха, свечение растёт вместе с ними. На паузе выпрямляется.
export function line(cv: HTMLCanvasElement, s: Scene, pad: number, A: number, base: string) {
  const { g, W, H } = fit(cv)
  if (!W) return
  const L = s.levels
  const w = W - pad * 2
  const px = pad + w * s.pos
  const y0 = H / 2
  const G = s.glow
  const amp = A * (s.calm ? 0.55 * L.on : (0.28 + 0.72 * L.lo) * L.on)
  const len = A > 8 ? 46 : 26
  g.lineCap = 'round'
  g.strokeStyle = base
  g.lineWidth = A > 8 ? 3 : 2
  g.beginPath()
  g.moveTo(Math.min(px + (A > 8 ? 10 : 0), W - pad), y0)
  g.lineTo(W - pad, y0)
  g.stroke()
  const P = new Path2D()
  for (let x = pad; x <= px; x += 2) {
    const e = Math.min(1, (x - pad) / 28, (px - x) / 28)
    const y = y0 + e * (Math.sin(((x - pad) / len) * Math.PI * 2 - L.ph * 3) * amp + Math.sin((x - pad) / 11 - L.ph * 8) * L.hi * A * 0.22)
    if (x === pad) P.moveTo(x, y)
    else P.lineTo(x, y)
  }
  P.lineTo(px, y0)
  g.lineJoin = 'round'
  g.strokeStyle = g.shadowColor = s.color
  const big = A > 8 ? 1 : 0.45
  // Сияние: рисуем только размытую тень, сама линия уведена за край холста. Поэтому у ореола нет жёсткой кромки.
  const k = cv.width / W
  const halo = (width: number, blur: number, alpha: number) => {
    g.save()
    g.shadowOffsetX = 4000 * k
    g.shadowBlur = blur * k
    g.globalAlpha = Math.min(1, alpha)
    g.lineWidth = width
    g.translate(-4000, 0)
    g.stroke(P)
    g.restore()
  }
  if (G > 0) {
    halo((7 + 9 * L.lo) * big, (A > 8 ? 22 + 20 * L.lo : 12 + 8 * L.lo) * G * big, (0.35 + 0.5 * L.lo) * G)
    halo((4 + 3 * L.lo) * big, (11 + 9 * L.hi) * G * big, 0.8 * G)
    halo(3 * big, 4 * G * big, 0.9 * G)
  }
  g.globalAlpha = 1
  g.lineWidth = A > 8 ? 3.4 : 2.4
  g.stroke(P)
  if (A > 8) {
    g.globalAlpha = 0.6 + 0.4 * L.on
    g.strokeStyle = '#fff'
    g.lineWidth = 1.3
    g.stroke(P)
    g.globalAlpha = 1
    g.fillStyle = '#fff'
    g.shadowColor = s.color
    g.shadowBlur = (12 + 22 * L.lo) * G
    g.beginPath()
    g.arc(px, y0, 8 + 2.5 * L.lo, 0, 7)
    g.fill()
    g.shadowBlur = 0
  }
}

// Пока волна не посчитана: ровный рисунок, зависящий только от номера обложки.
export const draftPeaks = (n: number) => Uint8Array.from({ length: 160 }, (_, i) => 255 * (0.25 + 0.5 * Math.abs(Math.sin(i * 0.37 + n) * Math.cos(i * 0.11 + n * 2))))

export function bars(cv: HTMLCanvasElement, s: Scene, p: Uint8Array) {
  const { g, W, H } = fit(cv)
  if (!W) return
  const L = s.levels
  const n = Math.min(p.length, Math.floor((W - 40) / 6))
  const st = (W - 40) / n
  for (let i = 0; i < n; i++) {
    const v = p[Math.floor((i * p.length) / n)] / 255
    const at = i / n
    const on = at <= s.pos
    const near = Math.max(0, 1 - (Math.abs(at - s.pos) * n) / 7)
    const h = Math.max(4, v * H * 0.62 * (1 + near * 0.5 * L.lo))
    g.fillStyle = on ? s.color : 'rgba(255,255,255,.3)'
    g.shadowColor = s.color
    g.shadowBlur = on ? (4 + 22 * near * L.lo + 8 * L.hi) * s.glow : 0
    g.beginPath()
    g.roundRect(20 + i * st, (H - h) / 2, st - 2.5, h, 2)
    g.fill()
  }
  g.shadowBlur = 0
}
