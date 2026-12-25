import type { Work } from '@/content/works'

// Работа с текстами на языке страницы: так её получает клиентский код.
export type ShownWork = Omit<Work, 'title' | 'summary' | 'showOnSite'> & { title: string; summary: string }

export type TypeFilter = 'all' | Work['type']
const TYPE_ORDER: Work['type'][] = ['web', 'bot', 'app', 'panel']

// Пиксельный рисунок обложки: по типу работы и её порядку среди работ того же типа (как в макете).
const ART: Record<Work['type'], string[]> = { web: ['landing', 'card', 'shop'], bot: ['bot', 'bell', 'faq'], app: ['booking', 'cart', 'cabinet'], panel: ['panel'] }
export const artFor = (type: Work['type'], nth: number) => ART[type][nth % ART[type].length]
export function withArt<T extends { type: Work['type'] }>(works: T[]): (T & { art: string })[] {
  const seen: Partial<Record<Work['type'], number>> = {}
  return works.map((w) => {
    const nth = seen[w.type] ?? 0
    seen[w.type] = nth + 1
    return { ...w, art: artFor(w.type, nth) }
  })
}

// Сегменты фильтра: «Все» и только те типы, у которых есть работы (пустой сегмент не показывается).
export const filtersFor = (types: Iterable<Work['type']>): TypeFilter[] => {
  const has = new Set(types)
  return ['all', ...TYPE_ORDER.filter((t) => has.has(t))]
}

// Хэши из старых ссылок. #<id> ведёт на страницу работы, остальное выбирает тип (#web, #bot, #app, #panel).
const HASH_TYPE: Record<string, TypeFilter> = { web: 'web', site: 'web', bot: 'bot', app: 'app', miniapp: 'app', panel: 'panel' }
export const typeFromHash = (hash: string): TypeFilter | null => HASH_TYPE[hash.replace(/^#/, '')] ?? null
export const idFromHash = (hash: string, works: ShownWork[]): string | null => {
  const id = hash.replace(/^#/, '')
  return works.some((w) => w.id === id) ? id : null
}

// Ключи сообщений portfolio для типа работы: typeOne.<ключ>, story.<ключ>, фильтр.
export const MSG_KEY = { web: 'site', bot: 'bot', app: 'miniapp', panel: 'panel' } as const
