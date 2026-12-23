import { Geologica, JetBrains_Mono, Roboto_Flex } from 'next/font/google'

// Шрифты кабинета и Mini App. Весь интерфейс на Geologica, Roboto Flex только в надписи DEPLOY,
// моноширинный только для кода, ключей и резервных кодов.
const text = Geologica({ subsets: ['latin', 'cyrillic'], variable: '--font-text', display: 'swap', fallback: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'] })
const brand = Roboto_Flex({ subsets: ['latin'], axes: ['wdth'], variable: '--font-brand', display: 'swap', fallback: ['system-ui', 'sans-serif'] })
const mono = JetBrains_Mono({ subsets: ['latin', 'cyrillic'], variable: '--font-mono', display: 'swap', fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'] })

export const fontVariables = [text, brand, mono].map((f) => f.variable).join(' ')
