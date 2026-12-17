import { describe, expect, it } from 'vitest'
import { checkNewPassword } from '@/server/owner'

describe('checkNewPassword (npm run owner:create)', () => {
  it('отклоняет пароль короче 12 символов', () => {
    expect(checkNewPassword('elevenchars', 'elevenchars')).toMatch(/12/)
  })

  it('отклоняет несовпадающий повтор', () => {
    expect(checkNewPassword('twelve-chars', 'twelve-charz')).toBe('Пароли не совпадают')
  })

  it('принимает 12 символов и совпадающий повтор', () => {
    expect(checkNewPassword('twelve-chars', 'twelve-chars')).toBeNull()
  })
})
