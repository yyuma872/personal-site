import { THEME_SCRIPT } from './theme'

// Ставится первым в <head>: тема известна до отрисовки, вспышки нет.
// nonce нужен только кабинету (CSP с nonce, proxy.ts); публичные страницы статические и обходятся без него.
export function ThemeScript({ nonce }: { nonce?: string }) {
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
}
