import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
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
const { listSessions, closeSessions } = await import('@/server/sessions')
const authRoute = await import('@/app/api/auth/[...all]/route')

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
let totpURI = ''

beforeAll(async () => {
  // Все запросы тестов без прокси идут с одного ключа лимита: чистим его от предыдущих файлов.
  await pool.query(`delete from rate_limit where key like '127.0.0.1|%'`)
  await createOwner(auth, { email: OWNER, password: PASSWORD })
  stale = await signIn()
  const setup = await signIn()
  const headers = new Headers({ cookie: setup })
  const res = await auth.api.enableTwoFactor({ body: { password: PASSWORD, method: 'totp' }, headers })
  if (res.method !== 'totp') throw new Error('expected totp')
  totpURI = res.totpURI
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

// Взломщик с открытым кабинетом знает пароль, но не держит телефон.
describe('входы на устройствах', () => {
  const copy = async (id: string) =>
    pool.query(`insert into session (id, token, user_id, user_agent, expires_at, created_at, updated_at) values ($1, 'token-' || $1, (select id from "user" where email = $2), 'deploy-dashboard/0.1.0 (linux)', now() + interval '1 day', now(), now())`, [id, OWNER])
  const ids = async () => (await pool.query('select id from session')).rows.map((r) => r.id as string)
  // Каждый код принимается один раз: возвращаем счётчик, чтобы тесты не ждали 30 секунд.
  const freshCode = async () => {
    await pool.query('update auth_guard set totp_last_step = null')
    return totpCode(totpURI)
  }
  beforeEach(async () => {
    req.cookie = fresh
    await pool.query(`delete from rate_limit where key like 'close-sessions|%'`)
    await pool.query(`delete from session where id = 'laptop'`)
    await copy('laptop')
  })

  it('показывает устройства без токенов и закрывает выбранное со свежим кодом', async () => {
    const list = await listSessions()
    expect(list[0]).toMatchObject({ current: true })
    expect(list.find((s) => s.id === 'laptop')).toMatchObject({ device: 'Приложение DEPLOY, Linux', current: false })
    expect(JSON.stringify(list)).not.toContain('token')
    const code = await freshCode()
    const res = await closeSessions({ id: 'laptop', code })
    expect(res.ok && res.items.map((s) => s.id)).not.toContain('laptop')
    expect(await ids()).not.toContain('laptop')
    expect(await asCookie(fresh)).toEqual({ api: 200, action: 200 })
    // Подсмотренный код второй раз не работает.
    await copy('laptop')
    expect(await closeSessions({ code })).toMatchObject({ ok: false })
    expect(await ids()).toContain('laptop')
  })

  it('без кода, с неверным кодом и после пяти попыток ничего не закрывается', async () => {
    const right = await freshCode()
    const wrong = right === '000000' ? '111111' : '000000'
    expect(await closeSessions({})).toMatchObject({ ok: false })
    for (let i = 0; i < 5; i++) expect(await closeSessions({ code: wrong })).toMatchObject({ ok: false, error: expect.stringContaining('не подошёл') })
    expect(await closeSessions({ code: right })).toMatchObject({ ok: false, error: expect.stringContaining('15 минут') })
    expect(await ids()).toContain('laptop')
    // Лимит на сессию взломщика: вход владельца паролем и кодом не блокируется.
    expect((await pool.query('select 1 from auth_guard g join "user" u on u.id = g.user_id where u.email = $1 and g.locked_until > now()', [OWNER])).rowCount).toBe(0)
  })

  it('адреса библиотеки в обход кода закрыты', async () => {
    const post = (path: string, body: unknown) =>
      authRoute.POST(new Request(`${process.env.BETTER_AUTH_URL}/api/auth${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: process.env.BETTER_AUTH_URL!, cookie: fresh }, body: JSON.stringify(body) }))
    const password = PASSWORD
    for (const path of [
      '/two-factor/get-totp-uri', '/two-factor/generate-backup-codes', '/two-factor/disable', '/two-factor/enable', '/change-password', '/verify-password',
      '/revoke-sessions', '/revoke-other-sessions', '/revoke-session', '/list-sessions', '/update-user', '/delete-user', '/two-factor/disable/', '//two-factor/disable', '/x/../two-factor/disable',
    ]) expect([path, (await post(path, { password, currentPassword: password, newPassword: 'another password 1', token: 'token-laptop' })).status]).toEqual([path, 404])
    expect(await ids()).toContain('laptop')
    expect(Object.keys(authRoute)).toEqual(['POST'])
    const trusted = await post('/two-factor/verify-totp', { code: await freshCode(), trustDevice: true })
    expect(trusted.status).toBe(400)
    expect(trusted.headers.getSetCookie()).toEqual([])
  })

  it('чужую сессию не видно и не закрыть, «выйти везде» закрывает все свои', async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('u2', 'x', 'other@example.com', true, now(), now())`)
    try {
      await pool.query(`insert into session (id, token, user_id, expires_at, created_at, updated_at) values ('foreign', 'f', 'u2', now() + interval '1 day', now(), now())`)
      expect((await listSessions()).map((s) => s.id)).not.toContain('foreign')
      await closeSessions({ id: 'foreign', code: await freshCode() })
      expect(await ids()).toContain('foreign')
      expect(await closeSessions({ code: await freshCode() })).toEqual({ ok: true, items: [] })
      expect((await pool.query('select 1 from session s join "user" u on u.id = s.user_id where u.email = $1', [OWNER])).rowCount).toBe(0)
      expect(await ids()).toContain('foreign')
      expect(await asCookie(fresh)).toEqual({ api: 401, action: 401 })
      await expect(listSessions()).rejects.toBeInstanceOf(OwnerError)
      await expect(closeSessions({ code: '123456' })).rejects.toBeInstanceOf(OwnerError)
    } finally {
      await pool.query(`delete from "user" where id = 'u2'`)
    }
  })
})
