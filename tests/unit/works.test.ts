import { describe, expect, it } from 'vitest'
import { SEED_WORKS as WORKS } from '@/content/works-seed'
import { MSG_KEY, filtersFor } from '@/components/portfolio/types'
import ru from '../../messages/ru.json'
import en from '../../messages/en.json'

describe('работы портфолио', () => {
  it('у каждого типа работы есть подписи в сообщениях ru и en, panel тоже', () => {
    const types = new Set(WORKS.map((w) => w.type))
    expect(types.has('panel')).toBe(true)
    for (const m of [ru, en]) {
      for (const tp of types) {
        const key = MSG_KEY[tp]
        expect(m.portfolio.typeOne, `${tp} typeOne`).toHaveProperty(key)
        expect(m.portfolio, `${tp} filter`).toHaveProperty(key)
        expect(m.portfolio.story[key as keyof typeof m.portfolio.story], `${tp} story`).toHaveLength(2)
      }
    }
  })

  it('фильтр показывает только типы, у которых есть работы', () => {
    expect(filtersFor(['web', 'bot'])).toEqual(['all', 'web', 'bot'])
    expect(filtersFor(['panel', 'web', 'app', 'bot'])).toEqual(['all', 'web', 'bot', 'app', 'panel'])
  })
})
