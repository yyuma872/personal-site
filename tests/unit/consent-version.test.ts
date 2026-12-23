import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import en from '../../messages/en.json'
import ru from '../../messages/ru.json'
import { CONSENT_VERSION } from '@/server/leads-intake'

// В заявке хранится версия текста согласия. Поменяли текст — поднимите CONSENT_VERSION и хеш здесь.
describe('версия согласия', () => {
  it('соответствует тексту у чекбокса', () => {
    const hash = createHash('sha256').update(`${ru.home.ask.consent}\n${en.home.ask.consent}`).digest('hex').slice(0, 12)
    expect([CONSENT_VERSION, hash]).toEqual(['2026-12-23', '810e153ae7e0'])
  })
})
