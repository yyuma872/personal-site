import { describe, expect, it } from 'vitest'
import { generatePassword, passwordStrength, randomInt, SETS } from '@/lib/vault/password'

describe('randomInt', () => {
  it('байты сверх кратного отбрасываются, а не берутся по модулю', () => {
    // 256 % 10 = 6: 250..255 дали бы лишние 0..5.
    const bytes = [255, 250, 249]
    expect(randomInt(10, () => bytes.shift()!)).toBe(9)
    expect(bytes).toHaveLength(0)
  })
  it('на всех 256 значениях байта каждый исход встречается одинаково часто', () => {
    const count = new Map<number, number>()
    for (let b = 0; b < 256; b++) {
      const src = [b, 0]
      const n = randomInt(26, () => src.shift()!)
      if (src.length) count.set(n, (count.get(n) ?? 0) + 1)
    }
    expect(new Set(count.values())).toEqual(new Set([9]))
    expect(count.size).toBe(26)
  })
})

describe('generatePassword', () => {
  const all = { lower: true, upper: true, digits: true, symbols: true }
  it('нужная длина, только выбранные наборы, каждый выбранный набор представлен', () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword(8, all)
      expect(p).toHaveLength(8)
      for (const set of Object.values(SETS)) expect([...p].some((c) => set.includes(c))).toBe(true)
    }
    expect(generatePassword(40, { ...all, symbols: false, upper: false })).toMatch(/^[a-z0-9]{40}$/)
    expect(generatePassword(12, { lower: false, upper: false, digits: true, symbols: false })).toMatch(/^\d{12}$/)
  })
  it('без наборов пусто, повторов между вызовами нет', () => {
    expect(generatePassword(20, { lower: false, upper: false, digits: false, symbols: false })).toBe('')
    expect(new Set(Array.from({ length: 100 }, () => generatePassword(20, all))).size).toBe(100)
  })
})

describe('passwordStrength', () => {
  it.each([
    ['', 0], ['короткий', 0], ['aaaaaaaaaaaaaa', 1], ['123456789012', 1], ['passwordpassword', 1], ['qwertyuiop12', 1], ['парольпароль', 1],
    ['кот на крыше', 1], ['мой кот любит', 1], ['мой кот любит рыбу', 2], ['кактус-7 играет на гармони', 3], ['xK9#mQ2$vL7!pR4z', 3],
    // Имя, слово и дата: перебираются по словарю.
    ['Марина04051990', 1], ['Alexander1995!', 1], ['Astana2024!!!', 1], ['P@ssw0rd2024!', 1], ['мой кот барсик!', 1], ['Марина Иванова 1990', 1],
  ] as const)('%s → %i', (p, level) => expect(passwordStrength(p)).toBe(level))
  it('случайный пароль из генератора проходит', () => {
    const all = { lower: true, upper: true, digits: true, symbols: true }
    for (let i = 0; i < 5000; i++) expect(passwordStrength(generatePassword(20, all))).toBeGreaterThanOrEqual(2)
  })
})
