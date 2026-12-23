// Чистая логика экранов проектов: подписи, годовая карта, перестановка. Без zod и серверных импортов.
import { plural } from '../../components/dashboard/knowledge/plural'
import { CLICKS_TZ } from '../dashboard/clicks'
import { daysBetween } from './report'

// День «2026-12-22» форматируем в UTC: сервер и браузер выдают одно и то же.
export const ruDay = (day: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('ru-RU', { ...opts, timeZone: 'UTC' })
const stampFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: CLICKS_TZ })
export const ruStamp = (at: Date) => stampFmt.format(at).replace(' в ', ', ')

export const commitsWord = (n: number) => plural(n, 'коммит', 'коммита', 'коммитов')

export function dueText(due: string, today: string): string {
  if (due === today) return 'срок сегодня'
  const n = daysBetween(today, due) - 1
  const days = (k: number) => `${k} ${plural(k, 'день', 'дня', 'дней')}`
  return n > 0 ? `до срока ${days(n)}` : `просрочено на ${days(-n)}`
}

export function splitTitle(name: string): [string, string] {
  const at = name.lastIndexOf(' ') + 1
  return [name.slice(0, at), name.slice(at)]
}

export const reportFileName = (name: string, from: string, to: string) =>
  `Отчёт ${name.replace(/[\\/:*?"<>|\s]+/g, ' ').trim()} ${from} ${to}.md`

export function moveItem<T>(list: T[], index: number, dir: number): T[] {
  const to = index + dir
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  ;[next[index], next[to]] = [next[to], next[index]]
  return next
}

export const heatLevel = (count: number, max: number) => (count ? Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) : 0)

export type HeatCell = { day: string; count: number; level: number; week: number; weekday: number }

/** Столбец — неделя, строка — день недели с понедельника. days идут подряд по возрастанию. */
export function heatmapGrid(days: string[], counts: number[]) {
  const max = Math.max(0, ...counts)
  const shift = (new Date(`${days[0]}T00:00:00Z`).getUTCDay() + 6) % 7
  const cells: HeatCell[] = days.map((day, i) => ({
    day,
    count: counts[i],
    level: heatLevel(counts[i], max),
    week: Math.floor((i + shift) / 7),
    weekday: (i + shift) % 7,
  }))
  const months: { week: number; label: string }[] = []
  for (const c of cells) {
    if (!c.day.endsWith('-01')) continue
    const last = months.at(-1)
    // Три столбца на подпись, и последняя не выезжает за край.
    if ((!last || c.week - last.week >= 3) && c.week <= cells.at(-1)!.week - 2) months.push({ week: c.week, label: ruDay(c.day, { month: 'short' }).replace('.', '') })
  }
  return { cells, months, weeks: cells.at(-1)!.week + 1 }
}
