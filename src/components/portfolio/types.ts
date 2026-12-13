import type { Work } from '@/content/works'

// Работа с текстами на языке страницы: так её получает клиентский код.
export type ShownWork = Omit<Work, 'title' | 'summary' | 'showOnSite' | 'type'> & { title: string; summary: string; type: Exclude<Work['type'], 'panel'> }

export type TypeFilter = 'all' | 'web' | 'bot' | 'app'
export const FILTERS: TypeFilter[] = ['all', 'web', 'bot', 'app']

// Хэши с главной и из ссылок. #wN открывает историю, остальное выбирает тип.
const HASH_TYPE: Record<string, TypeFilter> = { web: 'web', site: 'web', bot: 'bot', app: 'app', miniapp: 'app' }
export const typeFromHash = (hash: string): TypeFilter | null => HASH_TYPE[hash.replace(/^#/, '')] ?? null
export const idFromHash = (hash: string, works: ShownWork[]): string | null => {
  const id = hash.replace(/^#/, '')
  return works.some((w) => w.id === id) ? id : null
}

// Ключи сообщений portfolio для типа работы: typeOne.<ключ>, story.<ключ>, фильтр.
export const MSG_KEY = { web: 'site', bot: 'bot', app: 'miniapp' } as const
