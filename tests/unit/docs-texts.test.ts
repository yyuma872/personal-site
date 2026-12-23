import { describe, expect, it } from 'vitest'
import en from '../../messages/en.json'
import ru from '../../messages/ru.json'

describe('тексты документов', () => {
  for (const [locale, m, draft] of [['ru', ru, /Черновик/], ['en', en, /Draft/]] as const) {
    it(`${locale}: без заметок юриста, без пункта про 18 лет, с пометкой черновика`, () => {
      for (const doc of [m.docs.policy, m.docs.policyStore, m.docs.terms]) {
        const text = [doc.lead, doc.draft, ...doc.sections.flat(2)].join('\n')
        expect(text).not.toMatch(/\{\{|\[|18/)
        expect(doc.draft).toMatch(draft)
      }
      expect(JSON.stringify(m.docs.terms)).toContain('Telegram')
    })
    it(`${locale}: без пояснений для владельца`, () => {
      expect(JSON.stringify(m)).not.toMatch(/заполнит владелец|на сайте кнопка скачает|the owner will fill/i)
    })
  }
  it('разделов поровну', () => {
    for (const k of ['policy', 'policyStore', 'terms'] as const) expect(en.docs[k].sections).toHaveLength(ru.docs[k].sections.length)
  })
})
