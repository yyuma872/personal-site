// Отчёт по проекту: чистые функции. Дни, часы и дни недели считаются по Asia/Almaty.
import { almatyDay, CLICKS_TZ, lastDays } from '../dashboard/clicks'
import type { Commit, Stage } from './types'

export const COMMIT_TYPES = ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert', 'other'] as const
export type CommitType = (typeof COMMIT_TYPES)[number]
export const COMMIT_TYPE_LABELS: Record<CommitType, string> = {
  feat: 'Новое',
  fix: 'Исправления',
  docs: 'Документация',
  style: 'Оформление',
  refactor: 'Переделка',
  perf: 'Скорость',
  test: 'Тесты',
  build: 'Сборка',
  ci: 'CI',
  chore: 'Обслуживание',
  revert: 'Откаты',
  other: 'Другое',
}
export function commitType(message: string): CommitType {
  const prefix = /^([a-z]+)(?:\([^)]*\))?!?:/i.exec(message)?.[1].toLowerCase()
  return COMMIT_TYPES.find((t) => t === prefix) ?? 'other'
}

export const PERIOD_DAYS = [7, 30, 90] as const
export const MAX_PERIOD_DAYS = 366
export const HEATMAP_DAYS = 365
export type Period = { days: (typeof PERIOD_DAYS)[number] } | { from: string; to: string }

export type ReportCommit = Pick<Commit, 'message' | 'committedAt' | 'additions' | 'deletions'>
export type Report = {
  from: string
  to: string
  days: string[]
  perDay: number[]
  total: number
  previousTotal: number
  /** 0 — понедельник. */
  weekdays: number[]
  hours: number[]
  types: { type: CommitType; count: number }[]
  busiest: { day: string; count: number } | null
  /** Дни подряд с коммитами внутри периода. */
  streak: { longest: number; current: number }
  closedStages: { title: string; doneAt: Date }[]
  /** counted: у скольких коммитов периода известны строки. */
  lines: { additions: number; deletions: number; counted: number }
}

const toUtc = (day: string) => Date.parse(`${day}T00:00:00Z`)
const addDays = (day: string, n: number) => new Date(toUtc(day) + n * 86_400_000).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000) + 1

export function periodRange(period: Period, now: Date): { from: string; to: string } {
  if ('from' in period) return { from: period.from, to: period.to }
  const to = almatyDay(now)
  return { from: addDays(to, 1 - period.days), to }
}
// Начало прошлого такого же периода: с этого дня серверу нужны коммиты.
export const previousFrom = (from: string, to: string) => addDays(from, -daysBetween(from, to))

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: CLICKS_TZ, hour: '2-digit', hourCycle: 'h23' })

function countByDay(commits: { committedAt: Date }[], days: string[]): number[] {
  const byDay = new Map<string, number>()
  for (const c of commits) {
    const day = almatyDay(c.committedAt)
    byDay.set(day, (byDay.get(day) ?? 0) + 1)
  }
  return days.map((d) => byDay.get(d) ?? 0)
}

export function heatmap(commits: { committedAt: Date }[], now: Date, length = HEATMAP_DAYS): { days: string[]; counts: number[] } {
  const days = lastDays(almatyDay(now), length)
  return { days, counts: countByDay(commits, days) }
}

function streakOf(perDay: number[]) {
  let longest = 0
  let run = 0
  for (const n of perDay) {
    run = n ? run + 1 : 0
    longest = Math.max(longest, run)
  }
  // Последний день может ещё не кончиться: пустой он серию не обрывает.
  let current = 0
  for (let i = perDay.length - (perDay.at(-1) ? 1 : 2); i >= 0 && perDay[i]; i--) current++
  return { longest, current }
}

export function buildReport(input: {
  commits: ReportCommit[]
  stages: Pick<Stage, 'title' | 'status' | 'doneAt'>[]
  period: Period
  now: Date
}): Report {
  const { from, to } = periodRange(input.period, input.now)
  const days = lastDays(to, daysBetween(from, to))
  const prev = previousFrom(from, to)
  const current: ReportCommit[] = []
  let previousTotal = 0
  const weekdays = Array<number>(7).fill(0)
  const hours = Array<number>(24).fill(0)
  const types = new Map<CommitType, number>()
  const lines = { additions: 0, deletions: 0, counted: 0 }
  for (const c of input.commits) {
    const day = almatyDay(c.committedAt)
    if (day >= prev && day < from) previousTotal++
    if (day < from || day > to) continue
    current.push(c)
    weekdays[(new Date(toUtc(day)).getUTCDay() + 6) % 7]++
    hours[Number(hourFmt.format(c.committedAt))]++
    const type = commitType(c.message)
    types.set(type, (types.get(type) ?? 0) + 1)
    if (c.additions !== null && c.deletions !== null) {
      lines.additions += c.additions
      lines.deletions += c.deletions
      lines.counted++
    }
  }
  const perDay = countByDay(current, days)
  const max = Math.max(0, ...perDay)
  return {
    from,
    to,
    days,
    perDay,
    total: current.length,
    previousTotal,
    weekdays,
    hours,
    types: COMMIT_TYPES.flatMap((type) => (types.has(type) ? [{ type, count: types.get(type)! }] : [])).sort((a, b) => b.count - a.count),
    busiest: max ? { day: days[perDay.indexOf(max)], count: max } : null,
    streak: streakOf(perDay),
    closedStages: input.stages
      .filter((s) => s.status === 'done' && s.doneAt && almatyDay(s.doneAt) >= from && almatyDay(s.doneAt) <= to)
      .map((s) => ({ title: s.title, doneAt: s.doneAt! }))
      .sort((a, b) => a.doneAt.getTime() - b.doneAt.getTime()),
    lines,
  }
}

export type ReportLine = { kind: 'h1' | 'h2' | 'item' | 'text'; text: string }
const ru = (day: string) => day.split('-').reverse().join('.')
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

// Одно содержимое отчёта для Markdown и для страницы базы знаний.
export function reportLines(name: string, r: Report): ReportLine[] {
  const out: ReportLine[] = []
  const add = (kind: ReportLine['kind'], text: string) => out.push({ kind, text: oneLine(text) })
  add('h1', `Отчёт: ${name}`)
  add('text', `Период: ${ru(r.from)} — ${ru(r.to)}`)
  add('h2', 'Итоги')
  add('item', `Коммитов: ${r.total} (за прошлый такой же период: ${r.previousTotal})`)
  if (r.busiest) add('item', `Самый активный день: ${ru(r.busiest.day)} (${r.busiest.count})`)
  add('item', `Дней подряд: ${r.streak.longest}`)
  if (r.lines.counted) add('item', `Строк: +${r.lines.additions} / −${r.lines.deletions} (посчитано для ${r.lines.counted} из ${r.total} коммитов)`)
  add('h2', 'Типы работ')
  if (!r.total) add('text', 'Коммитов не было.')
  for (const t of r.types) add('item', `${COMMIT_TYPE_LABELS[t.type]}${t.type === 'other' ? '' : ` (${t.type})`}: ${t.count}`)
  add('h2', 'Закрытые этапы')
  if (!r.closedStages.length) add('text', 'Ни одного.')
  for (const s of r.closedStages) add('item', `${s.title} (${ru(almatyDay(s.doneAt))})`)
  return out
}

const escapeMd = (s: string) => s.replace(/[\\`*_[\]<>|]/g, '\\$&')
const MD_PREFIX = { h1: '# ', h2: '## ', item: '- ', text: '' }

export function reportMarkdown(name: string, r: Report): string {
  const lines = reportLines(name, r)
  // Пункты одного списка идут подряд, остальное разделено пустой строкой.
  return lines.map((l, i) => (i ? (l.kind === 'item' && lines[i - 1].kind === 'item' ? '\n' : '\n\n') : '') + MD_PREFIX[l.kind] + escapeMd(l.text)).join('') + '\n'
}
