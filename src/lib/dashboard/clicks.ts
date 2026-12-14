// Клики по «Заказать»: дни считаются по Asia/Almaty, дни без кликов — нули.
export const CLICKS_TZ = 'Asia/Almaty'
export const CLICKS_DAYS = 60 // 30 дней и 30 перед ними для сравнения

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CLICKS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

// Календарный день в Алматы: «2026-12-14».
export const almatyDay = (now: Date): string => dayFmt.format(now)

// Последние n дней по возрастанию, последний — сегодня.
export function lastDays(today: string, n: number): string[] {
  const [y, m, d] = today.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10))
}

export type ClickRow = { day: string; count: number }

export function fillClicks(rows: ClickRow[], days: string[]): number[] {
  const byDay = new Map(rows.map((r) => [r.day, r.count]))
  return days.map((d) => byDay.get(d) ?? 0)
}

export type ClicksData = { days: string[]; counts: number[] }
