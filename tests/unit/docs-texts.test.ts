import { describe, expect, it } from 'vitest'
import ru from '../../messages/ru.json'

describe('тексты документов', () => {
  it('без заметок юриста, без пункта про 18 лет, с пометкой черновика', () => {
    for (const doc of [ru.docs.policy, ru.docs.policyStore, ru.docs.terms]) {
      const text = [doc.lead, doc.draft, ...doc.sections.flat(2)].join('\n')
      expect(text).not.toMatch(/\{\{|\[|18/)
      expect(doc.draft).toMatch(/Черновик/)
    }
    expect(JSON.stringify(ru.docs.terms)).toContain('Telegram')
  })
  it('без пояснений для владельца', () => {
    expect(JSON.stringify(ru)).not.toMatch(/заполнит владелец|на сайте кнопка скачает/i)
  })
})
