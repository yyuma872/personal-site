import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT, layoutSchema, sanitizeLayout } from '@/lib/dashboard/layout'
import { almatyDay, fillClicks, lastDays } from '@/lib/dashboard/clicks'

describe('layoutSchema', () => {
  it('принимает известные виджеты в любом порядке', () => {
    expect(layoutSchema.parse(['recentNotes', 'orderClicks'])).toEqual(['recentNotes', 'orderClicks'])
    expect(layoutSchema.parse([])).toEqual([])
  })
  it('отклоняет неизвестный виджет, повтор и не массив', () => {
    expect(layoutSchema.safeParse(['orderClicks', 'hack']).success).toBe(false)
    expect(layoutSchema.safeParse(['orderClicks', 'orderClicks']).success).toBe(false)
    expect(layoutSchema.safeParse('orderClicks').success).toBe(false)
  })
})

describe('sanitizeLayout', () => {
  it('выбрасывает чужое и повторы, при мусоре даёт порядок по умолчанию', () => {
    expect(sanitizeLayout(['botStatus', 'x', 'botStatus', 'orderClicks'])).toEqual(['botStatus', 'orderClicks'])
    expect(sanitizeLayout(null)).toEqual(DEFAULT_LAYOUT)
  })
})

describe('клики по дням Asia/Almaty', () => {
  it('день меняется по времени Алматы (UTC+5), а не UTC', () => {
    // 19:30 UTC 13 декабря = 00:30 14 декабря в Алматы
    expect(almatyDay(new Date('2026-12-13T19:30:00Z'))).toBe('2026-12-14')
    expect(almatyDay(new Date('2026-12-13T18:30:00Z'))).toBe('2026-12-13')
  })
  it('lastDays идёт по возрастанию и переходит через границу месяца и года', () => {
    expect(lastDays('2027-01-02', 4)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
  it('fillClicks ставит нули в дни без записей', () => {
    const days = lastDays('2026-12-14', 3)
    expect(fillClicks([{ day: '2026-12-14', count: 5 }, { day: '2026-12-01', count: 9 }], days)).toEqual([0, 0, 5])
  })
})
