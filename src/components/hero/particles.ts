// Чистая часть облака частиц DEPLOY: выборка точек из пикселей слова, число частиц, состояние сцены.
// Без DOM и WebGL, поэтому покрыта юнит-тестами (tests/unit/particles.test.ts). Источник: design/mockups/01-home.html.

export type ImageLike = { data: ArrayLike<number>; width: number; height: number }
export type InkBox = { x0: number; y0: number; w: number; h: number; n: number }
export type SceneState = 'hero' | 'cloud' | 'hidden' | 'reassemble'

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
export const smooth = (v: number) => {
  v = clamp01(v)
  return v * v * (3 - 2 * v)
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
// Близко к cubic-bezier(0.23, 1, 0.32, 1).
export const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 4)

// Число частиц и базовый размер точки по ширине окна (как в макете).
export const particleCount = (vw: number) => (vw >= 1100 ? 11000 : vw >= 700 ? 7500 : 4200)
export const particleSize = (vw: number) => (vw >= 1100 ? 3.4 : vw >= 700 ? 2.8 : 2.1)

const inked = (img: ImageLike, i: number) => img.data[i * 4 + 3] >= 128

// Рамка закрашенных пикселей (альфа ≥ 128).
export function inkBox(img: ImageLike): InkBox | null {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      if (!inked(img, y * img.width + x)) continue
      n++
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  return n ? { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n } : null
}

// count точек [u, v, z]: u, v — случайный закрашенный пиксель с дрожанием внутри него, нормированный к рамке чернил (0…1);
// z — глубина -1…1 (размер, яркость, цвет).
export function samplePoints(img: ImageLike, count: number, rand: () => number = Math.random): Float32Array {
  const box = inkBox(img)
  if (!box) throw new Error('samplePoints: в изображении нет чернил')
  const ink = new Int32Array(box.n)
  for (let i = 0, k = 0; i < img.width * img.height; i++) if (inked(img, i)) ink[k++] = i
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const p = ink[Math.min(box.n - 1, Math.floor(rand() * box.n))]
    const x = p % img.width, y = (p - x) / img.width
    out[i * 3] = Math.min(1, (x - box.x0 + rand()) / box.w)
    out[i * 3 + 1] = Math.min(1, (y - box.y0 + rand()) / box.h)
    out[i * 3 + 2] = rand() * 2 - 1
  }
  return out
}

// Состояние по прогрессу якорей: K — вход «Обо мне», P — уход к работам, C — подход к заказу (все 0…1, сглажены).
export function sceneState({ K, P, C }: { K: number; P: number; C: number }): SceneState {
  if (C > 0) return 'reassemble'
  if (P >= 0.5) return 'hidden'
  if (K >= 0.5) return 'cloud'
  return 'hero'
}
