import { describe, expect, it } from 'vitest'
import { WORKS, getWorks, type Work } from '@/content/works'
import { routing } from '@/i18n/routing'
import { MSG_KEY, filtersFor } from '@/components/portfolio/types'
import ru from '../../messages/ru.json'
import en from '../../messages/en.json'

const work = (id: string, showOnSite: boolean): Work => ({
  id, title: { ru: id, en: id }, type: 'web', summary: { ru: '', en: '' }, cover: 'site-0', year: 2026, stack: [], showOnSite,
})

describe('getWorks', () => {
  it('отдаёт только showOnSite и сохраняет порядок', () => {
    const list = [work('a', true), work('b', false), work('c', true)]
    expect(getWorks('ru', list).map((w) => w.id)).toEqual(['a', 'c'])
  })

  it('заглушки: 10 работ, id уникальны, тексты на всех локалях', () => {
    expect(WORKS).toHaveLength(10)
    expect(new Set(WORKS.map((w) => w.id)).size).toBe(10)
    for (const w of WORKS) {
      expect(['web', 'bot', 'app', 'panel']).toContain(w.type)
      for (const l of routing.locales) {
        expect(w.title[l], `${w.id}.title.${l}`).toBeTruthy()
        expect(w.summary[l], `${w.id}.summary.${l}`).toBeTruthy()
      }
    }
  })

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

  it('первые три работы на главной — по одной каждого направления', () => {
    expect(getWorks('en').slice(0, 3).map((w) => w.type)).toEqual(['web', 'bot', 'app'])
  })
})
