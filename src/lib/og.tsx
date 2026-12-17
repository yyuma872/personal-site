import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Цвета тёмной темы (tokens.css): картинки для соцсетей и иконки всегда тёмные.
export const OG = { bg: '#0B0C0A', raised: '#121410', ink: '#F0F2EA', ink2: '#A2A698', lime: '#C8FF2E' } as const

const font = (file: string) => readFile(join(process.cwd(), 'assets/fonts', file))

// Шрифты для ImageResponse читаются из файла при сборке (Next 16 › opengraph-image › Using external data).
export async function ogFonts() {
  const [display, mono] = await Promise.all([font('Unbounded-Bold.subset.ttf'), font('JetBrainsMono-Medium.subset.ttf')])
  return [
    { name: 'Unbounded', data: display, weight: 700 as const, style: 'normal' as const },
    { name: 'JetBrains Mono', data: mono, weight: 500 as const, style: 'normal' as const },
  ]
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

// Иконка вкладки: SVG-монограмма из MONOGRAM, лайм на тёмном. Веб-шрифты в иконке не грузятся,
// поэтому буквы рисует системный жирный гротеск; для iOS есть apple-icon в Unbounded.
export function iconSvg(monogram: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${OG.bg}"/><text x="16" y="21.5" text-anchor="middle" font-family="Unbounded, 'Arial Black', 'Segoe UI', system-ui, sans-serif" font-weight="800" font-size="${monogram.length > 1 ? 14 : 19}" letter-spacing="-0.5" fill="${OG.lime}">${escape(monogram)}</text></svg>`
}
