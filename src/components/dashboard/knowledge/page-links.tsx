// Ссылки между страницами в редакторе: пункты меню «[[» и «@» и переход по клику.
import type { SuggestionMenuOptions } from '@blocknote/core/extensions'
import { linkedPageId, pageHref, pathOf } from '@/lib/kb'
import { DEFAULT_TITLE, type KbNode } from './kb-context'
import { PageGlyph } from './Tree'

const LIMIT = 10
const low = (s: string) => s.toLocaleLowerCase('ru')

// Защищённых записей в меню нет совсем: при открытом сейфе в дереве стоят их настоящие названия,
// и текст ссылки унёс бы такое название на сервер.
export function pageLinkItems(nodes: KbNode[], currentId: string, query: string, insert: (href: string, title: string) => void) {
  const q = low(query.trim())
  const hits = nodes
    .filter((n) => n.kind !== 'secret' && n.id !== currentId && low(n.title || DEFAULT_TITLE).includes(q))
    .sort((a, b) => Number(low(b.title).startsWith(q)) - Number(low(a.title).startsWith(q)) || b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, LIMIT)
  // Название пункта — ещё и его React-ключ: одинаковые различаем номером.
  const seen = new Map<string, number>()
  return hits.map((n) => {
    const title = n.title || DEFAULT_TITLE
    const at = (seen.get(title) ?? 0) + 1
    seen.set(title, at)
    return {
      title: at > 1 ? `${title} (${at})` : title,
      subtext: pathOf(nodes, n.id).map((p) => p.title || DEFAULT_TITLE).join(' / ') || 'В корне',
      group: 'Ссылка на страницу',
      icon: <PageGlyph icon={n.icon} kind={n.kind} size={18} />,
      onItemClick: () => insert(pageHref(n.id), title),
    }
  })
}

// «@» внутри слова (адрес почты) меню не открывает.
export const atWordStart: NonNullable<SuggestionMenuOptions['shouldOpen']> = (tr) => {
  const { $from } = tr.selection
  const prev = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset)
  return !prev || /[\s(«"]/.test(prev)
}

// Ссылка на свою страницу открывается здесь же, остальные — в новой вкладке, как было.
export function openLink(event: MouseEvent, push: (href: string) => void): boolean {
  const a = (event.target as HTMLElement).closest('a')
  const href = a?.getAttribute('href')
  if (!a || !href) return false
  event.preventDefault()
  const id = a.origin === location.origin ? linkedPageId(href) : null
  if (id && !event.metaKey && !event.ctrlKey && !event.shiftKey) push(pageHref(id))
  else if (/^(https?|mailto|tel):$/.test(a.protocol)) window.open(a.href, '_blank', 'noopener,noreferrer')
  return true
}
