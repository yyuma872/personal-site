export const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v))
export const smooth = (t: number) => t * t * (3 - 2 * t)
export const mix = (a: number, b: number, t: number) => a + (b - a) * t

// Повторяемый генератор: при пересчёте узоры и частицы встают так же.
export function createRandom(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

// Матрица Байера 4×4 для пиксельного растра.
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16
