import { clamp, mix } from './math'

// Бумажный самолётик: 3D-модель из сложенного листа. x вперёд, y вверх, z вбок.
export type Vec = [number, number, number]
export type VertexName = 'n' | 'k' | 'kb' | 'l' | 'r' | 'tl' | 'tr' | 'ml' | 'mr'

export const VERTICES: Record<VertexName, Vec> = {
  n: [2.15, 0, 0],
  k: [-1.35, -0.66, 0],
  kb: [-1.62, -0.5, 0],
  l: [-1.5, 0.06, 0.1],
  r: [-1.5, 0.06, -0.1],
  tl: [-1.72, 0.3, 1.32],
  tr: [-1.72, 0.3, -1.32],
  ml: [-1.6, 0.17, 0.66],
  mr: [-1.6, 0.17, -0.66],
}

// Первые две грани — киль, остальные — крылья.
const FACES: [VertexName, VertexName, VertexName][] = [
  ['n', 'k', 'l'],
  ['n', 'k', 'r'],
  ['n', 'l', 'ml'],
  ['n', 'ml', 'tl'],
  ['n', 'r', 'mr'],
  ['n', 'mr', 'tr'],
]

const LIGHT: Vec = [-0.38, 0.8, 0.46]
const TONES = [[70, 92, 232], [150, 168, 255], [214, 223, 255], [255, 255, 255]]

export function tone(v: number): number[] {
  const t = clamp(v) * 2.999
  const i = t | 0
  const f = t - i
  return TONES[i].map((a, k) => mix(a, TONES[i + 1][k], f) | 0)
}

// Грани от дальней к ближней с освещённостью. rotated — вершины после поворота.
export function shadeFaces(rotated: Record<VertexName, Vec>) {
  const lightLength = Math.hypot(...LIGHT)
  return FACES.map((names, index) => {
    const [a, b, c] = names.map((name) => rotated[name])
    const u = b.map((q, k) => q - a[k])
    const w = c.map((q, k) => q - a[k])
    let normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const l = Math.hypot(...normal) || 1
    normal = normal.map((q) => (q / l) * (normal[2] < 0 ? -1 : 1))
    const shade = (normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2]) / lightLength
    return { names, index, depth: (a[2] + b[2] + c[2]) / 3, shade }
  }).sort((a, b) => a.depth - b.depth)
}

export function triangle(g: CanvasRenderingContext2D, a: number[], b: number[], c: number[]) {
  g.beginPath()
  g.moveTo(a[0], a[1])
  g.lineTo(b[0], b[1])
  g.lineTo(c[0], c[1])
  g.closePath()
}
