import type { Work } from '@/content/works'

// Работа с текстами на языке страницы: так её получает клиентский код.
export type ShownWork = Omit<Work, 'title' | 'summary' | 'showOnSite'> & { title: string; summary: string }

export type TypeFilter = 'all' | Work['type']
const TYPE_ORDER: Work['type'][] = ['web', 'bot', 'app', 'panel']

// Сегменты фильтра: «Все» и только те типы, у которых есть работы (пустой сегмент не показывается).
export const filtersFor = (types: Iterable<Work['type']>): TypeFilter[] => {
  const has = new Set(types)
  return ['all', ...TYPE_ORDER.filter((t) => has.has(t))]
}

// Хэши с главной и из ссылок. #wN открывает историю, остальное выбирает тип (#web, #bot, #app, #panel).
const HASH_TYPE: Record<string, TypeFilter> = { web: 'web', site: 'web', bot: 'bot', app: 'app', miniapp: 'app', panel: 'panel' }
export const typeFromHash = (hash: string): TypeFilter | null => HASH_TYPE[hash.replace(/^#/, '')] ?? null
export const idFromHash = (hash: string, works: ShownWork[]): string | null => {
  const id = hash.replace(/^#/, '')
  return works.some((w) => w.id === id) ? id : null
}

// Ключи сообщений portfolio для типа работы: typeOne.<ключ>, story.<ключ>, фильтр.
export const MSG_KEY = { web: 'site', bot: 'bot', app: 'miniapp', panel: 'panel' } as const
