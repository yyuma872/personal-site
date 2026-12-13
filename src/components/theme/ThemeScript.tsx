import { THEME_SCRIPT } from './theme'

// Ставится первым в <head>: тема известна до отрисовки, вспышки нет.
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
}
