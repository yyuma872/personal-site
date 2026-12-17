import { describe, expect, it } from 'vitest'
import { authOptions } from '@/server/auth-options'

describe('сессия кабинета', () => {
  it('живёт 3 дня и продлевается не чаще раза в сутки', () => {
    expect(authOptions.session).toMatchObject({ expiresIn: 3 * 24 * 60 * 60, updateAge: 24 * 60 * 60 })
  })
})
