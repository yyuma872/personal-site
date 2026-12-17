// Чистые части бота: блоки BlockNote для «Входящих», состояние виджета, текст сводки. Без БД и сети.
import { CLICKS_TZ } from '@/lib/dashboard/clicks'

export const STALE_MS = 7 * 86_400_000

type Text = { type: 'text'; text: string; styles: Record<string, boolean> }
type Link = { type: 'link'; href: string; content: Text[] }
export type Inline = Text | Link

const text = (t: string, styles: Record<string, boolean> = {}): Text => ({ type: 'text', text: t, styles })

// Только http(s): другие схемы (javascript:, data:) остаются обычным текстом.
const URL_RE = /https?:\/\/[^\s<>]+/g
const TRAILING = /[.,;:!?)»]+$/

export function toInline(input: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const m of input.matchAll(URL_RE)) {
    const url = m[0].replace(TRAILING, '')
    const start = m.index
    if (start > last) out.push(text(input.slice(last, start)))
    out.push({ type: 'link', href: url, content: [text(url)] })
    last = start + url.length
  }
  if (last < input.length) out.push(text(input.slice(last)))
  return out.length ? out : [text('')]
}

const stamp = new Intl.DateTimeFormat('ru-RU', { timeZone: CLICKS_TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

// «17.12 15:00 » жирным: время по Алматы, чтобы заметки читались как дневник.
export function stampLabel(now: Date): string {
  const p = Object.fromEntries(stamp.formatToParts(now).map((x) => [x.type, x.value]))
  return `${p.day}.${p.month} ${p.hour}:${p.minute} `
}

const id = () => crypto.randomUUID()

export function noteBlock(body: string, now: Date) {
  return { id: id(), type: 'paragraph' as const, props: {}, content: [text(stampLabel(now), { bold: true }), ...toInline(body)], children: [] as unknown[] }
}

// Файл «Входящих»: имя ссылкой на маршрут раздачи (только для владельца кабинета). Имя файла приходит от пользователя, поэтому всегда текст.
export function fileBlock(name: string, href: string, now: Date) {
  const link: Link = { type: 'link', href, content: [text(name)] }
  return { id: id(), type: 'paragraph' as const, props: {}, content: [text(stampLabel(now), { bold: true }), text('Файл: '), link], children: [] as unknown[] }
}

export function imageBlock(url: string, caption: string) {
  return { id: id(), type: 'image' as const, props: { url, caption, name: '', showPreview: true }, children: [] as unknown[] }
}

export type BotState = 'connected' | 'lost' | 'off'

export function botState(a: { hasToken: boolean; lastUpdateAt: Date | null; now: Date }): BotState {
  if (!a.hasToken) return 'off'
  return a.lastUpdateAt && a.now.getTime() - a.lastUpdateAt.getTime() < STALE_MS ? 'connected' : 'lost'
}

export function clicksText(n: number): string {
  const m10 = n % 10
  const m100 = n % 100
  const word = m10 === 1 && m100 !== 11 ? 'клик' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'клика' : 'кликов'
  return `Вчера: ${n} ${word} по «Заказать»`
}
