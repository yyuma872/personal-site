import { describe, expect, it } from 'vitest'
import { OwnerError, ownerErrorResponse, ownerStatus } from '@/server/guard-core'

const OWNER = 'owner@test.local'
const session = (over: { email?: string; twoFactorEnabled?: boolean | null } = {}) => ({
  user: { email: OWNER, twoFactorEnabled: true, ...over },
})

describe('ownerStatus', () => {
  it('без сессии: 401', () => {
    expect(ownerStatus(null, OWNER)).toBe(401)
  })

  it('сессия без второго фактора: 403', () => {
    expect(ownerStatus(session({ twoFactorEnabled: false }), OWNER)).toBe(403)
    expect(ownerStatus(session({ twoFactorEnabled: null }), OWNER)).toBe(403)
  })

  it('чужая почта даже со вторым фактором: 403', () => {
    expect(ownerStatus(session({ email: 'other@test.local' }), OWNER)).toBe(403)
  })

  it('почта сравнивается без учёта регистра', () => {
    expect(ownerStatus(session({ email: 'Owner@Test.Local' }), OWNER)).toBeNull()
  })

  it('владелец с пройденным вторым фактором: доступ есть', () => {
    expect(ownerStatus(session(), OWNER)).toBeNull()
  })
})

describe('ownerErrorResponse', () => {
  it('превращает OwnerError в JSON-ответ с тем же кодом', async () => {
    const res = ownerErrorResponse(new OwnerError(403))
    expect(res?.status).toBe(403)
    expect(await res?.json()).toEqual({ error: 'forbidden' })
    expect(ownerErrorResponse(new OwnerError(401))?.status).toBe(401)
  })

  it('чужие ошибки не глотает', () => {
    expect(ownerErrorResponse(new Error('boom'))).toBeNull()
  })
})
