import { describe, expect, it } from 'vitest'
import { lastDays } from '@/lib/dashboard/clicks'
import { dueText, heatLevel, heatmapGrid, moveItem, reportFileName, ruStamp, splitTitle } from '@/lib/projects/view'

describe('годовая карта', () => {
  // 2026-12-22 — вторник.
  const days = lastDays('2026-12-22', 365)
  const counts = days.map((d) => (d === '2026-12-22' ? 8 : d === '2026-12-21' ? 1 : 0))
  const grid = heatmapGrid(days, counts)

  it('неделя — столбец, понедельник — первая строка', () => {
    const today = grid.cells.at(-1)!
    expect(today).toMatchObject({ day: '2026-12-22', weekday: 1, week: grid.weeks - 1, count: 8, level: 4 })
    expect(grid.cells.at(-2)).toMatchObject({ weekday: 0, week: grid.weeks - 1, level: 1 })
    expect(grid.cells).toHaveLength(365)
    expect(grid.weeks).toBeLessThanOrEqual(54)
    expect(grid.cells[0].week).toBe(0)
  })

  it('подписи месяцев не наезжают друг на друга', () => {
    expect(grid.months.length).toBeGreaterThanOrEqual(11)
    for (let i = 1; i < grid.months.length; i++) expect(grid.months[i].week - grid.months[i - 1].week).toBeGreaterThanOrEqual(3)
  })

  it('уровни: 0 только без коммитов, максимум всегда 4', () => {
    expect([heatLevel(0, 20), heatLevel(1, 20), heatLevel(10, 20), heatLevel(20, 20), heatLevel(1, 1)]).toEqual([0, 1, 2, 4, 4])
    expect(heatLevel(0, 0)).toBe(0)
  })
})

describe('подписи', () => {
  it('срок', () => {
    expect(dueText('2027-01-03', '2026-12-22')).toBe('до срока 12 дней')
    expect(dueText('2026-12-23', '2026-12-22')).toBe('до срока 1 день')
    expect(dueText('2026-12-22', '2026-12-22')).toBe('срок сегодня')
    expect(dueText('2026-12-19', '2026-12-22')).toBe('просрочено на 3 дня')
  })

  it('время — по Алматы, одинаково на сервере и в браузере', () => {
    expect(ruStamp(new Date('2026-12-21T20:30:00Z'))).toBe('22 декабря, 01:30')
  })

  it('заголовок делится на начало и выделенное последнее слово', () => {
    expect(splitTitle('Сайт для клиники')).toEqual(['Сайт для ', 'клиники'])
    expect(splitTitle('Бот')).toEqual(['', 'Бот'])
  })

  it('имя файла отчёта без запрещённых знаков', () => {
    expect(reportFileName('a/b: "тест"?', '2026-12-01', '2026-12-22')).toBe('Отчёт a b тест 2026-12-01 2026-12-22.md')
  })
})

describe('перестановка', () => {
  it('меняет соседей и не выходит за края', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    const same = ['a', 'b']
    expect(moveItem(same, 0, -1)).toBe(same)
    expect(moveItem(same, 1, 1)).toBe(same)
  })
})
