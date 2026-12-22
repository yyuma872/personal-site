import { describe, expect, it } from 'vitest'
import { checkNewPassword, ownerEmailForScript } from '@/server/owner'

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

describe('ownerEmailForScript', () => {
  it('без записи в БД: аргумент, иначе OWNER_EMAIL', () => {
    expect(ownerEmailForScript(' A@B.co ', undefined, 'env@b.co')).toEqual({ email: 'a@b.co' })
    expect(ownerEmailForScript(undefined, undefined, 'Env@b.co')).toEqual({ email: 'env@b.co' })
  })
  it('после смены почты берёт новую и не даёт создать владельца для старой', () => {
    expect(ownerEmailForScript(undefined, 'new@b.co', 'old@b.co')).toEqual({ email: 'new@b.co' })
    expect(ownerEmailForScript('old@b.co', 'new@b.co', 'old@b.co')).toEqual({ email: 'old@b.co', conflict: 'new@b.co' })
    expect(ownerEmailForScript('new@b.co', 'new@b.co', 'old@b.co')).toEqual({ email: 'new@b.co' })
  })
})
