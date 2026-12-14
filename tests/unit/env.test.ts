import { describe, expect, it } from 'vitest'
import { parseEnv } from '@/env'

describe('parseEnv', () => {
  it('без DATABASE_URL падает с понятной ошибкой, где названа переменная', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/)
  })

  it('отклоняет DATABASE_URL не в формате postgres URL', () => {
    expect(() => parseEnv({ DATABASE_URL: 'localhost:5432/db' })).toThrow(/DATABASE_URL/)
  })

  it('не печатает значение переменной в ошибке', () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://u:secret-pass@h/db' })).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining('secret-pass') }),
    )
  })

  it('принимает корректный postgres URL', () => {
    const url = 'postgres://u:p@localhost:5432/db'
    expect(parseEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url)
  })
})
