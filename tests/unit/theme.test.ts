import { describe, expect, it } from 'vitest'
import { THEME_KEY, readMode, resolveTheme, writeMode } from '@/components/theme/theme'
import { THEME_SCRIPT } from '@/components/theme/theme'

type Store = Pick<Storage, 'getItem' | 'setItem'>

const memory = (init: Record<string, string> = {}): Store & { data: Record<string, string> } => {
  const data = { ...init }
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) }
}
const broken: Store = {
  getItem: () => { throw new Error('denied') },
  setItem: () => { throw new Error('denied') },
}

describe('resolveTheme', () => {
  it('system следует prefers-color-scheme', () => {
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
  })
  it('явный выбор сильнее системы', () => {
    expect(resolveTheme('dark', true)).toBe('dark')
    expect(resolveTheme('light', false)).toBe('light')
  })
})

describe('хранилище', () => {
  it('ключ theme', () => expect(THEME_KEY).toBe('theme'))
  it('читает сохранённый режим', () => expect(readMode(memory({ theme: 'light' }))).toBe('light'))
  it('мусор и пустое дают system', () => {
    expect(readMode(memory({ theme: 'purple' }))).toBe('system')
    expect(readMode(memory())).toBe('system')
  })
  it('недоступное хранилище не роняет', () => {
    expect(readMode(broken)).toBe('system')
    expect(() => writeMode(broken, 'dark')).not.toThrow()
  })
  it('сохраняет выбор', () => {
    const s = memory()
    writeMode(s, 'dark')
    expect(s.data.theme).toBe('dark')
  })
})

// Inline-скрипт выполняется в «браузере» из подставных объектов.
function runScript(opts: { stored?: string; prefersLight?: boolean; storageThrows?: boolean; noMatchMedia?: boolean }) {
  const attrs: Record<string, string> = {}
  const meta = { content: '', setAttribute: (_: string, v: string) => void (meta.content = v) }
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => void (attrs[k] = v) },
    querySelector: () => meta,
  }
  const localStorage = opts.storageThrows ? broken : memory(opts.stored ? { theme: opts.stored } : {})
  const matchMedia = opts.noMatchMedia ? undefined : (q: string) => ({ matches: q.includes('light') && !!opts.prefersLight })
  const window = { matchMedia }
  new Function('document', 'window', 'localStorage', 'matchMedia', THEME_SCRIPT)(document, window, localStorage, matchMedia)
  return { theme: attrs['data-theme'], mode: attrs['data-theme-mode'], color: meta.content }
}

describe('THEME_SCRIPT', () => {
  it('system и светлая система дают light', () => {
    expect(runScript({ prefersLight: true })).toEqual({ theme: 'light', mode: 'system', color: '#F0F0F2' })
  })
  it('system и тёмная система дают dark', () => {
    expect(runScript({ prefersLight: false })).toEqual({ theme: 'dark', mode: 'system', color: '#050509' })
  })
  it('сохранённый выбор сильнее системы', () => {
    expect(runScript({ stored: 'dark', prefersLight: true }).theme).toBe('dark')
    expect(runScript({ stored: 'light', prefersLight: false }).theme).toBe('light')
  })
  it('без хранилища и matchMedia тёмная', () => {
    expect(runScript({ storageThrows: true, noMatchMedia: true })).toMatchObject({ theme: 'dark', mode: 'system' })
  })
})
