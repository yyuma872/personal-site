'use client'

import { useCallback, useEffect, useState } from 'react'
import { THEME_BG, readMode, resolveTheme, writeMode, type ResolvedTheme, type ThemeMode } from './theme'

const lightQuery = () => window.matchMedia?.('(prefers-color-scheme: light)')

function applyTheme(theme: ResolvedTheme, mode: ThemeMode) {
  const d = document.documentElement
  const set = () => {
    d.dataset.theme = theme
    d.dataset.themeMode = mode
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BG[theme])
  }
  // Смена темы: перекрёстное затухание через View Transitions (только прозрачность), без поддержки мгновенно.
  if (d.dataset.theme !== theme && document.startViewTransition && !document.hidden) document.startViewTransition(set)
  else set()
}

// Первую тему ставит inline-скрипт; хук только меняет её и следит за системой.
// До гидрации на сервере значения по умолчанию, после монтирования берутся из хранилища.
export function useTheme(): { mode: ThemeMode; resolved: ResolvedTheme; setMode: (m: ThemeMode) => void } {
  // null до монтирования: тему уже поставил inline-скрипт, трогать её до чтения хранилища нельзя.
  const [mode, setModeState] = useState<ThemeMode | null>(null)
  const [resolved, setResolved] = useState<ResolvedTheme>('dark')

  useEffect(() => {
    // Синхронизация с внешним хранилищем после гидрации.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModeState(readMode(localStorage))
  }, [])

  useEffect(() => {
    if (mode === null) return
    const sync = () => {
      const t = resolveTheme(mode, !!lightQuery()?.matches)
      applyTheme(t, mode)
      setResolved(t)
    }
    sync()
    if (mode !== 'system') return
    const q = lightQuery()
    q?.addEventListener('change', sync)
    return () => q?.removeEventListener('change', sync)
  }, [mode])

  const setMode = useCallback((m: ThemeMode) => {
    writeMode(localStorage, m)
    setModeState(m)
  }, [])

  return { mode: mode ?? 'system', resolved, setMode }
}
