'use client'

import { useTranslations } from 'next-intl'
import { THEME_MODES, type ThemeMode } from './theme'
import { useTheme } from './useTheme'

const ICONS: Record<ThemeMode, React.ReactNode> = {
  system: (
    <>
      <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" />
    </>
  ),
  dark: (
    <path d="M13 9.6A5.5 5.5 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
  ),
  light: (
    <>
      <circle cx="8" cy="8" r="2.9" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
}
const LABEL_KEY = { system: 'themeSystem', dark: 'themeDark', light: 'themeLight' } as const

type Labels = { theme: string } & Record<(typeof LABEL_KEY)[ThemeMode], string>

// Переключатель темы на три положения (DESIGN.md › Капсула меню, .sheet-prefs).
export function ThemeSwitch() {
  const t = useTranslations('common')
  return (
    <ThemeSwitchView
      labels={{ theme: t('theme'), themeSystem: t('themeSystem'), themeDark: t('themeDark'), themeLight: t('themeLight') }}
    />
  )
}

// Без next-intl: кабинет живёт вне [locale] и передаёт подписи сам.
export function ThemeSwitchView({ labels }: { labels: Labels }) {
  const { mode, setMode } = useTheme()
  return (
    <div className="seg seg-theme" role="group" aria-label={labels.theme} data-theme-switch="">
      {THEME_MODES.map((m) => (
        <button key={m} type="button" data-theme-mode={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">{ICONS[m]}</svg>
          {labels[LABEL_KEY[m]]}
        </button>
      ))}
    </div>
  )
}
