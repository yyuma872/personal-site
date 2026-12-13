import { describe, expect, it } from 'vitest'
import { WORKS, getWorks, type Work } from '@/content/works'
import { routing } from '@/i18n/routing'

const work = (id: string, showOnSite: boolean): Work => ({
  id, title: { ru: id, en: id }, type: 'web', summary: { ru: '', en: '' }, cover: 'site-0', year: 2026, stack: [], showOnSite,
})

describe('getWorks', () => {
  it('отдаёт только showOnSite и сохраняет порядок', () => {
    const list = [work('a', true), work('b', false), work('c', true)]
    expect(getWorks('ru', list).map((w) => w.id)).toEqual(['a', 'c'])
  })

  it('заглушки из макета: 9 работ, id уникальны, тексты на всех локалях', () => {
    expect(WORKS).toHaveLength(9)
    expect(new Set(WORKS.map((w) => w.id)).size).toBe(9)
    for (const w of WORKS) {
      expect(['web', 'bot', 'app', 'panel']).toContain(w.type)
      for (const l of routing.locales) {
        expect(w.title[l], `${w.id}.title.${l}`).toBeTruthy()
        expect(w.summary[l], `${w.id}.summary.${l}`).toBeTruthy()
      }
    }
  })

  it('первые три работы на главной — по одной каждого направления', () => {
    expect(getWorks('en').slice(0, 3).map((w) => w.type)).toEqual(['web', 'bot', 'app'])
  })
})
