// Рисованные обложки и цвет неона из прототипа design/mockups/15-player.html. Без React: строки из констант.
const PAL = [['#C8FF2E', '#0F2A1D', '#F0F2EA'], ['#FF4B2B', '#1B0F2E', '#FFD21F'], ['#2457FF', '#F0F2EA', '#0B0C0A'], ['#FFB800', '#7A0F1E', '#0B0C0A'], ['#00C2A8', '#0A1D3A', '#FF5C39'], ['#E8E4D4', '#C3161C', '#0B0C0A'], ['#7A2BFF', '#0B0C0A', '#C8FF2E'], ['#0B0C0A', '#FF7A00', '#F0F2EA']]
export const LIME = '#C8FF2E'

// Номер обложки по id трека: один и тот же трек всегда выглядит одинаково.
export const artNumber = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % 48

export function drawnCover(n: number): string {
  const [a, b, c] = PAL[n % 8]
  const art = [
    `<circle cx="50" cy="50" r="38" fill="${a}"/><circle cx="50" cy="50" r="26" fill="${b}"/><circle cx="50" cy="50" r="14" fill="${c}"/><rect x="50" width="50" height="100" fill="${b}" opacity=".55"/>`,
    [0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${i * 15}" y="${[60, 30, 48, 10, 38, 22, 66][i]}" width="11" height="100" fill="${i === 3 ? c : a}"/>`).join(''),
    `<path d="M0 100 50 8l50 92z" fill="${a}"/><circle cx="72" cy="26" r="13" fill="${c}"/>`,
    [0, 1, 2, 3, 4].map((i) => `<path d="M-5 ${20 + i * 17}Q25 ${2 + i * 17} 50 ${20 + i * 17}T105 ${20 + i * 17}" stroke="${i === 2 ? c : a}" stroke-width="7" fill="none"/>`).join(''),
    `<path d="M0 0h50v50H0zM50 50h50v50H50z" fill="${a}"/><circle cx="50" cy="50" r="24" fill="${c}"/>`,
    `<path d="M100 0A100 100 0 0 0 0 100h34A66 66 0 0 1 100 34z" fill="${a}"/><circle cx="80" cy="80" r="14" fill="${c}"/>`,
  ][Math.floor(n / 8) % 6]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="100" fill="${b}"/>${art}</svg>`
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const spread = (c: ArrayLike<number>) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])
const light = (c: ArrayLike<number>) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]

// Самый светлый из насыщенных цветов рисованной обложки.
export const neon = (n: number) => PAL[n % 8].filter((h) => spread(rgb(h)) > 90).sort((a, b) => light(rgb(b)) - light(rgb(a)))[0] ?? LIME

// Мини-плеер на светлой теме: лайм и жёлтый на бумаге не видно, берём тот же цвет вдвое темнее.
export const onLight = (hex: string) =>
  light(rgb(hex)) > 130 ? `#${rgb(hex).map((v) => Math.round(v / 2).toString(16).padStart(2, '0')).join('')}` : hex

// Насыщенный цвет загруженной обложки (пиксели RGBA), поднятый до полной яркости; серая картинка даёт лайм.
export function vivid(data: Uint8ClampedArray): string {
  let best = [0, 0, 0]
  let score = 0
  for (let i = 0; i < data.length; i += 4) {
    const c = data.subarray(i, i + 3)
    const s = spread(c) * (spread(c) / (Math.max(c[0], c[1], c[2]) || 1))
    if (s > score) [best, score] = [[c[0], c[1], c[2]], s]
  }
  if (spread(best) < 60) return LIME
  const k = 255 / Math.max(...best)
  return `#${best.map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join('')}`
}

const image = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })

const canvasOf = (img: HTMLImageElement, side: number) => {
  const cv = document.createElement('canvas')
  cv.width = cv.height = side
  const g = cv.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, side, side)
  return { cv, g }
}

// Браузер: цвет из картинки обложки (свой origin, canvas не «пачкается»).
export async function colorOf(src: string): Promise<string> {
  const { g } = canvasOf(await image(src), 24)
  return vivid(g.getImageData(0, 0, 24, 24).data)
}

// Браузер: PNG рисованной обложки для Media Session (SVG там понимают не все).
export async function drawnPng(n: number): Promise<string> {
  return canvasOf(await image(`data:image/svg+xml,${encodeURIComponent(drawnCover(n))}`), 512).cv.toDataURL('image/png')
}
