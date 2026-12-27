import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getAuth } from '@/server/auth'
import { getPool } from '@/server/db/client'
import { OwnerError } from '@/server/guard-core'
import { createOwner } from '@/server/owner'
import { cookieHeader, totpCode } from '../setup/auth'

// M1 аудита 2b: сессия, полученная по одному паролю до включения TOTP, после включения в другой сессии
// кабинет не открывает. Охрана настоящая (requireOwner → getAuth → БД), подменён только next/headers.
const req = vi.hoisted(() => ({ cookie: '' }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ cookie: req.cookie }) }))

const documentsRoute = await import('@/app/api/documents/route')
const { listDocuments } = await import('@/server/documents')
const { listSessions, closeSession, closeAllSessions } = await import('@/server/sessions')

const OWNER = process.env.OWNER_EMAIL!
const PASSWORD = 'owner sessions password'
const auth = getAuth()
const pool = getPool()

async function signIn(): Promise<string> {
  const res = await auth.api.signInEmail({ body: { email: OWNER, password: PASSWORD }, returnHeaders: true })
  return cookieHeader(res.headers.getSetCookie())
}

async function asCookie(cookie: string) {
  req.cookie = cookie
  const api = (await documentsRoute.GET()).status
  const action = await listDocuments().then(
    () => 200,
    (e: unknown) => (e instanceof OwnerError ? e.status : Promise.reject(e)),
  )
  return { api, action }
}

let stale = ''
let fresh = ''

beforeAll(async () => {
  // Все запросы тестов без прокси идут с одного ключа лимита: чистим его от предыдущих файлов.
  await pool.query(`delete from rate_limit where key like '127.0.0.1|%'`)
  await createOwner(auth, { email: OWNER, password: PASSWORD })
  stale = await signIn()
  const setup = await signIn()
  const headers = new Headers({ cookie: setup })
  const res = await auth.api.enableTwoFactor({ body: { password: PASSWORD, method: 'totp' }, headers })
  if (res.method !== 'totp') throw new Error('expected totp')
  const verified = await auth.api.verifyTOTP({ body: { code: totpCode(res.totpURI) }, headers, returnHeaders: true })
  fresh = cookieHeader(verified.headers.getSetCookie())
  // Клиентский revokeOtherSessions() намеренно не вызывается.
})

afterAll(() => pool.end())

describe('включение TOTP закрывает старые сессии на сервере', () => {
  it('сессия после подтверждения кода открывает кабинет', async () => {
    expect(await asCookie(fresh)).toEqual({ api: 200, action: 200 })
  })

  it('сессия, полученная одним паролем до включения TOTP, получает 401 или 403 в API и в server action', async () => {
    const { api, action } = await asCookie(stale)
    expect([401, 403]).toContain(api)
    expect([401, 403]).toContain(action)
  })

  it('сессия, созданная раньше момента включения TOTP, не проходит, даже если её не удалили', async () => {
    await pool.query(`update auth_guard set two_factor_enabled_at = two_factor_enabled_at + interval '1 minute'`)
    try {
      expect(await asCookie(fresh)).toEqual({ api: 403, action: 403 })
    } finally {
      await pool.query(`update auth_guard set two_factor_enabled_at = two_factor_enabled_at - interval '1 minute'`)
    }
  })
})

// Список входов: чужое устройство закрывается сразу, чужого пользователя кнопки не касаются.
describe('входы на устройствах', () => {
  const copy = async (id: string, userId = '(select id from "user" where email = $2)', ua = 'deploy-dashboard/0.1.0 (linux)') =>
    pool.query(`insert into session (id, token, user_id, user_agent, expires_at, created_at, updated_at) values ($1, 'token-' || $1, ${userId}, $3, now() + interval '1 day', now(), now())`, [id, OWNER, ua])
  const ids = async () => (await pool.query('select id from session')).rows.map((r) => r.id as string)

  it('показывает устройства без токенов и закрывает выбранное', async () => {
    req.cookie = fresh
    await copy('laptop')
    const list = await listSessions()
    expect(list[0]).toMatchObject({ current: true })
    expect(list.find((s) => s.id === 'laptop')).toMatchObject({ device: 'Приложение DEPLOY, Linux', current: false })
    expect(JSON.stringify(list)).not.toContain('token')
    expect((await closeSession('laptop')).map((s) => s.id)).not.toContain('laptop')
    expect(await ids()).not.toContain('laptop')
    expect(await asCookie(fresh)).toEqual({ api: 200, action: 200 })
  })

  it('чужую сессию не видно и не закрыть, «выйти везде» закрывает все свои', async () => {
    req.cookie = fresh
    await pool.query(`insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('u2', 'x', 'other@example.com', true, now(), now())`)
    try {
      await pool.query(`insert into session (id, token, user_id, expires_at, created_at, updated_at) values ('foreign', 'f', 'u2', now() + interval '1 day', now(), now())`)
      await copy('laptop')
      expect((await listSessions()).map((s) => s.id)).not.toContain('foreign')
      await closeSession('foreign')
      expect(await ids()).toContain('foreign')
      await closeAllSessions()
      expect((await pool.query('select 1 from session s join "user" u on u.id = s.user_id where u.email = $1', [OWNER])).rowCount).toBe(0)
      expect(await ids()).toContain('foreign')
      expect(await asCookie(fresh)).toEqual({ api: 401, action: 401 })
      await expect(listSessions()).rejects.toBeInstanceOf(OwnerError)
      await expect(closeAllSessions()).rejects.toBeInstanceOf(OwnerError)
    } finally {
      await pool.query(`delete from "user" where id = 'u2'`)
    }
  })
})
