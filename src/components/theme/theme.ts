// Тема: режим system | dark | light в localStorage['theme'], итог на <html data-theme>.
// Модуль без 'use client': его читают и серверный ThemeScript, и клиентский useTheme.

export type ThemeMode = 'system' | 'dark' | 'light'
export type ResolvedTheme = 'dark' | 'light'
type Store = Pick<Storage, 'getItem' | 'setItem'>

export const THEME_KEY = 'theme'
export const THEME_MODES: readonly ThemeMode[] = ['system', 'dark', 'light']
export const THEME_BG: Record<ResolvedTheme, string> = { dark: '#050509', light: '#F0F0F2' }

const isMode = (v: unknown): v is ThemeMode => THEME_MODES.includes(v as ThemeMode)

export const resolveTheme = (mode: ThemeMode, prefersLight: boolean): ResolvedTheme =>
  mode === 'system' ? (prefersLight ? 'light' : 'dark') : mode

export function readMode(store: Store): ThemeMode {
  try {
    const v = store.getItem(THEME_KEY)
    return isMode(v) ? v : 'system'
  } catch {
    return 'system'
  }
}

export function writeMode(store: Store, mode: ThemeMode): void {
  try {
    store.setItem(THEME_KEY, mode)
  } catch {
    // хранилище недоступно: выбор живёт до перезагрузки
  }
}

// Inline-скрипт в <head>: ставит тему до первой отрисовки. ES5, без зависимостей.
// Неизвестная система даёт тёмную (DESIGN.md › Тема).
export const THEME_SCRIPT = `(function () {
  var d = document.documentElement, m = 'system';
  try { m = localStorage.getItem('${THEME_KEY}') || 'system'; } catch (e) {}
  if (m !== 'dark' && m !== 'light') m = 'system';
  var light = m === 'light' || (m === 'system' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
  d.setAttribute('data-theme-mode', m);
  d.setAttribute('data-theme', light ? 'light' : 'dark');
  var tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute('content', light ? '${THEME_BG.light}' : '${THEME_BG.dark}');
})();`
