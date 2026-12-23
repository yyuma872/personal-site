import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Цвета публичной части: картинки для соцсетей и иконки — чёрный, синий и белый.
export const OG = { night: '#050509', blue: '#1B34FF', white: '#FFFFFF', ink2: '#D0D0D4' } as const

const font = (file: string) => readFile(join(process.cwd(), 'assets/fonts', file))

// Шрифты для ImageResponse читаются из файла при сборке (Next 16 › opengraph-image › Using external data).
export async function ogFonts() {
  const [regular, semibold] = await Promise.all([font('Geologica-Regular.ttf'), font('Geologica-SemiBold.ttf')])
  return [
    { name: 'Geologica', data: regular, weight: 400 as const, style: 'normal' as const },
    { name: 'Geologica', data: semibold, weight: 600 as const, style: 'normal' as const },
  ]
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

// Иконка вкладки: белая монограмма над синим горизонтом. Веб-шрифты в иконке не грузятся,
// поэтому буквы рисует системный жирный гротеск; для iOS есть apple-icon в Geologica.
export function iconSvg(monogram: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><clipPath id="c"><rect width="32" height="32" rx="8"/></clipPath></defs><g clip-path="url(#c)"><rect width="32" height="32" fill="${OG.night}"/><circle cx="16" cy="60" r="34" fill="${OG.blue}"/></g><text x="16" y="21" text-anchor="middle" font-family="Geologica, 'Arial Black', 'Segoe UI', system-ui, sans-serif" font-weight="800" font-size="${monogram.length > 1 ? 14 : 19}" letter-spacing="-0.5" fill="${OG.white}">${escape(monogram)}</text></svg>`
}
