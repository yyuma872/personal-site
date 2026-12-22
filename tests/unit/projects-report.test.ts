import { describe, expect, it } from 'vitest'
import { buildReport, commitType, heatmap, periodRange, reportMarkdown, type ReportCommit } from '@/lib/projects/report'
import { isRepo, isStale } from '@/lib/projects/types'

// 2026-12-22 20:00 UTC = 2026-12-23 01:00 в Алматы: «сегодня» уже 23-е.
const NOW = new Date('2026-12-22T20:00:00Z')
const c = (at: string, message = 'feat: x', additions: number | null = null, deletions: number | null = null): ReportCommit => ({
  committedAt: new Date(at),
  message,
  additions,
  deletions,
})

describe('isRepo', () => {
  it('только owner/name без . и ..', () => {
    for (const ok of ['a/b', 'My-Org/repo_1.js', 'a/.github']) expect(isRepo(ok), ok).toBe(true)
    for (const bad of ['a', 'a/b/c', '../b', 'a/..', './b', 'a/.', 'a/ b', 'a/b?x=1', 'a/b#', '%2e%2e/b', '', 'https://github.com/a/b'])
      expect(isRepo(bad), bad).toBe(false)
  })
})

describe('isStale', () => {
  it('без синхронизации или старше часа', () => {
    expect(isStale(null, NOW)).toBe(true)
    expect(isStale(new Date(NOW.getTime() - 59 * 60_000), NOW)).toBe(false)
    expect(isStale(new Date(NOW.getTime() - 61 * 60_000), NOW)).toBe(true)
  })
})

describe('commitType', () => {
  it('берёт тип из префикса conventional commits, остальное other', () => {
    expect(commitType('feat: a')).toBe('feat')
    expect(commitType('Fix(api)!: a')).toBe('fix')
    expect(commitType('docs(readme): a')).toBe('docs')
    for (const m of ['Merge branch x', 'wip: a', 'feature: a', 'feat a', 'constructor: a', '']) expect(commitType(m), m).toBe('other')
  })
})

describe('periodRange', () => {
  it('7, 30, 90 дней заканчиваются сегодняшним днём Алматы', () => {
    expect(periodRange({ days: 7 }, NOW)).toEqual({ from: '2026-12-17', to: '2026-12-23' })
    expect(periodRange({ days: 30 }, NOW)).toEqual({ from: '2026-11-24', to: '2026-12-23' })
  })
  it('свой период как есть', () => {
    expect(periodRange({ from: '2026-01-01', to: '2026-01-10' }, NOW)).toEqual({ from: '2026-01-01', to: '2026-01-10' })
  })
})

describe('buildReport', () => {
  const commits = [
    c('2026-12-16T18:59:00Z'), // 16-е 23:59 в Алматы: прошлый период
    c('2026-12-16T19:00:00Z', 'fix: a', 10, 2), // 17-е 00:00: текущий
    c('2026-12-18T05:00:00Z', 'feat: b', 5, 1), // пт 18-е 10:00
    c('2026-12-19T05:30:00Z', 'feat: c'), // сб 19-е 10:30
    c('2026-12-19T06:00:00Z', 'просто правка'),
    c('2026-12-22T10:00:00Z', 'docs: d'), // вт 22-е 15:00
    c('2026-12-09T10:00:00Z'), // раньше прошлого периода (10..16)
    c('2026-12-23T19:00:00Z'), // 24-е: позже периода
  ]
  const stages = [
    { title: 'в периоде', status: 'done' as const, doneAt: new Date('2026-12-20T00:00:00Z') },
    { title: 'раньше', status: 'done' as const, doneAt: new Date('2026-12-01T00:00:00Z') },
    { title: 'не закрыт', status: 'doing' as const, doneAt: null },
  ]
  const r = buildReport({ commits, stages, period: { days: 7 }, now: NOW })

  it('считает дни по Алматы с нулями и сравнивает с прошлым периодом', () => {
    expect(r.days).toEqual(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'])
    expect(r.perDay).toEqual([1, 1, 2, 0, 0, 1, 0])
    expect(r).toMatchObject({ from: '2026-12-17', to: '2026-12-23', total: 5, previousTotal: 1 })
  })

  it('дни недели с понедельника и часы по Алматы', () => {
    expect(r.weekdays).toEqual([0, 1, 0, 1, 1, 2, 0])
    expect(r.hours).toHaveLength(24)
    expect([r.hours[0], r.hours[10], r.hours[11], r.hours[15]]).toEqual([1, 2, 1, 1])
  })

  it('типы по убыванию, без нулевых', () => {
    expect(r.types).toEqual([
      { type: 'feat', count: 2 },
      { type: 'fix', count: 1 },
      { type: 'docs', count: 1 },
      { type: 'other', count: 1 },
    ])
  })

  it('самый активный день, серии, этапы, строки кода', () => {
    expect(r.busiest).toEqual({ day: '2026-12-19', count: 2 })
    // Сегодня (23-е) ещё не кончилось: текущая серия считается по вчера.
    expect(r.streak).toEqual({ longest: 3, current: 1 })
    expect(r.closedStages).toEqual([{ title: 'в периоде', doneAt: stages[0].doneAt }])
    expect(r.lines).toEqual({ additions: 15, deletions: 3, counted: 2 })
  })

  it('пустой период', () => {
    const e = buildReport({ commits: [], stages: [], period: { days: 30 }, now: NOW })
    expect(e).toMatchObject({ total: 0, previousTotal: 0, busiest: null, streak: { longest: 0, current: 0 }, types: [], closedStages: [] })
    expect(e.perDay).toHaveLength(30)
  })

  it('Markdown содержит итоги и не даёт названиям ломать разметку', () => {
    const md = reportMarkdown('Мой *проект*\n# x', r)
    expect(md.startsWith('# Отчёт: Мой \\*проект\\* # x\n')).toBe(true)
    expect(md).toContain('17.12.2026 — 23.12.2026')
    expect(md).toContain('- Коммитов: 5 (за прошлый такой же период: 1)')
    expect(md).toContain('- Новое (feat): 2')
    expect(md).toContain('- в периоде (20.12.2026)')
    expect(md).toContain('- Строк: +15 / −3 (посчитано для 2 из 5 коммитов)')
    expect(md.endsWith('\n')).toBe(true)
    expect(reportMarkdown('p', buildReport({ commits: [], stages: [], period: { days: 7 }, now: NOW }))).toContain('Коммитов не было')
  })
})

describe('heatmap', () => {
  it('365 дней по Алматы, последний — сегодня', () => {
    const h = heatmap([c('2026-12-22T20:00:00Z'), c('2025-12-23T00:00:00Z'), c('2025-12-20T00:00:00Z')], NOW)
    expect(h.days).toHaveLength(365)
    expect(h.days.at(-1)).toBe('2026-12-23')
    expect(h.days[0]).toBe('2025-12-24')
    expect(h.counts.reduce((a, b) => a + b)).toBe(1)
    expect(h.counts.at(-1)).toBe(1)
  })
})
