// Общее для сервера и клиента базы знаний: виды страниц, цвета тегов, сортировка и фильтр. Без зависимостей.
export const PAGE_KINDS = ['page', 'folder', 'secret'] as const
export type PageKind = (typeof PAGE_KINDS)[number]
/** Название защищённой записи в базе всегда такое: настоящее лежит внутри шифротекста. */
export const SECRET_TITLE = 'Защищённая запись'

export const TAG_COLORS = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'] as const
export type TagColor = (typeof TAG_COLORS)[number]
export type Tag = { id: string; name: string; color: TagColor }

export const SORT_MODES = ['manual', 'title', 'updated', 'created'] as const
export type SortMode = (typeof SORT_MODES)[number]
export const SORT_LABELS: Record<SortMode, string> = { manual: 'Вручную', title: 'По названию', updated: 'Недавно изменённые', created: 'Недавно созданные' }

export type SortableNode = { id: string; parentId: string | null; title: string; kind: PageKind; position: number; createdAt: Date; updatedAt: Date; tagIds: string[] }

const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })
const COMPARE: Record<SortMode, (a: SortableNode, b: SortableNode) => number> = {
  manual: (a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime(),
  title: (a, b) => collator.compare(a.title, b.title),
  updated: (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  created: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
}
const folderFirst = (a: SortableNode, b: SortableNode) => Number(b.kind === 'folder') - Number(a.kind === 'folder')

// Во всех режимах, кроме ручного, папки выше страниц.
export function sortNodes<T extends SortableNode>(nodes: T[], mode: SortMode): T[] {
  return [...nodes].sort((a, b) => (mode === 'manual' ? 0 : folderFirst(a, b)) || COMPARE[mode](a, b))
}

// Страница подходит, если у неё есть все выбранные теги. Без выбранных фильтра нет.
export function filterByTags<T extends SortableNode>(nodes: T[], selected: string[]): T[] {
  return selected.length ? nodes.filter((n) => selected.every((t) => n.tagIds.includes(t))) : []
}

// Предки от корня (без самой страницы).
export function pathOf<T extends SortableNode>(nodes: T[], id: string): T[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out: T[] = []
  for (let p = byId.get(byId.get(id)?.parentId ?? ''); p; p = byId.get(p.parentId ?? '')) out.unshift(p)
  return out
}

export const pageHref = (id: string) => `/dashboard/knowledge/${id}`
// Адрес страницы базы знаний: относительный (так вставляет редактор) или полный (так копируют из строки браузера).
const PAGE_HREF = /^(?:https?:\/\/[^/?#]+)?\/dashboard\/knowledge\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:[?#].*)?$/i
export function linkedPageId(href: unknown): string | null {
  return typeof href === 'string' ? (PAGE_HREF.exec(href)?.[1].toLowerCase() ?? null) : null
}
