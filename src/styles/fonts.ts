import { Cormorant_Garamond, JetBrains_Mono, Onest, Unbounded } from 'next/font/google'

// Шрифты DESIGN.md › Шрифты. Имена переменных как в токенах макетов.
const display = Unbounded({ subsets: ['latin', 'cyrillic'], variable: '--font-display', display: 'swap', fallback: ['Onest', 'system-ui', 'sans-serif'] })
const text = Onest({ subsets: ['latin', 'cyrillic'], variable: '--font-text', display: 'swap', fallback: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'] })
const accent = Cormorant_Garamond({ subsets: ['latin', 'cyrillic'], weight: ['500', '600'], style: 'italic', variable: '--font-accent', display: 'swap', fallback: ['Georgia', 'serif'] })
const mono = JetBrains_Mono({ subsets: ['latin', 'cyrillic'], variable: '--font-mono', display: 'swap', fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'] })

export const fontVariables = [display, text, accent, mono].map((f) => f.variable).join(' ')
