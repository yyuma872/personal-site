import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT, sanitizeLayout } from '@/lib/dashboard/layout'
import { layoutSchema } from '@/lib/dashboard/layout-schema'
import { almatyDay, fillClicks, lastDays } from '@/lib/dashboard/clicks'

describe('layoutSchema', () => {
  it('принимает блоки с размерами в любом порядке', () => {
    const v = [{ id: 'recentNotes', size: 'S' }, { id: 'orderClicks', size: 'M' }]
    expect(layoutSchema.parse(v)).toEqual(v)
    expect(layoutSchema.parse([])).toEqual([])
  })
  it('отклоняет неизвестный блок, чужой размер, повтор и не массив', () => {
    expect(layoutSchema.safeParse([{ id: 'hack', size: 'S' }]).success).toBe(false)
    expect(layoutSchema.safeParse([{ id: 'botStatus', size: 'XL' }]).success).toBe(false)
    expect(layoutSchema.safeParse([{ id: 'botStatus', size: 'S' }, { id: 'botStatus', size: 'M' }]).success).toBe(false)
    expect(layoutSchema.safeParse('orderClicks').success).toBe(false)
  })
})

describe('sanitizeLayout', () => {
  it('старая расстановка из строк получает размеры по умолчанию', () => {
    expect(sanitizeLayout(['botStatus', 'orderClicks'])).toEqual([{ id: 'botStatus', size: 'S' }, { id: 'orderClicks', size: 'L' }])
  })
  it('выбрасывает чужое и повторы, чинит размер, при мусоре даёт расстановку по умолчанию', () => {
    expect(sanitizeLayout([{ id: 'botStatus', size: 'L' }, { id: 'x', size: 'S' }, 'botStatus', { id: 'recentDocs', size: '?' }, null])).toEqual([
      { id: 'botStatus', size: 'L' },
      { id: 'recentDocs', size: 'M' },
    ])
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

describe('блок «Плеер»', () => {
  it('в расстановку по умолчанию не входит, добавленный сохраняется', () => {
    expect(DEFAULT_LAYOUT.map((t) => t.id)).not.toContain('player')
    expect(sanitizeLayout([{ id: 'player', size: 'L' }])).toEqual([{ id: 'player', size: 'L' }])
  })
})
