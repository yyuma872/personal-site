import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { eq } from 'drizzle-orm'
import { createAuth } from '@/server/create-auth'
import { createOwner } from '@/server/owner'
import { account, user } from '@/server/db/schema'
import { cookieHeader, enableTotp, totpCode } from '../setup/auth'

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const db = drizzle({ client: pool })
const BASE = 'http://localhost:3000'
// Тесты разводят лимиты по IP через X-Forwarded-For, как будто перед сервером стоит прокси на 127.0.0.1.
const auth = createAuth(db, { secret: process.env.BETTER_AUTH_SECRET!, baseURL: BASE, trustedProxy: '127.0.0.1' })

afterAll(() => pool.end())

// Каждый тест со своим IP: лимит считается на пару IP + путь.
let ipSeq = 0
const nextIp = () => `203.0.113.${++ipSeq}`

function post(path: string, body: unknown, { ip, cookie }: { ip: string; cookie?: string }) {
  const headers = new Headers({ 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': ip })
  if (cookie) headers.set('cookie', cookie)
  return auth.handler(new Request(`${BASE}/api/auth${path}`, { method: 'POST', headers, body: JSON.stringify(body) }))
}

const PASSWORD = 'correct horse battery'
const OWNER = 'owner-int@test.local'
const TOTP_USER = 'totp-int@test.local'
let totpURI = ''

beforeAll(async () => {
  await createOwner(auth, { email: OWNER, password: PASSWORD })
  await createOwner(auth, { email: TOTP_USER, password: PASSWORD })
  totpURI = await enableTotp(auth, TOTP_USER, PASSWORD)
})

describe('createOwner', () => {
  it('создаёт пользователя с хешем пароля, а не самим паролем', async () => {
    const [row] = await db.select().from(user).innerJoin(account, eq(account.userId, user.id)).where(eq(user.email, OWNER))
    expect(row.account.providerId).toBe('credential')
    expect(row.account.password).toBeTruthy()
    expect(row.account.password).not.toContain(PASSWORD)
    expect(row.user.twoFactorEnabled).toBe(false)
  })

  it('при повторном запуске сообщает, что владелец уже есть, и пароль не меняет', async () => {
    const [before] = await db.select().from(account).innerJoin(user, eq(account.userId, user.id)).where(eq(user.email, OWNER))
    await expect(createOwner(auth, { email: OWNER, password: 'another password 123' })).resolves.toBe('exists')
    const [after] = await db.select().from(account).innerJoin(user, eq(account.userId, user.id)).where(eq(user.email, OWNER))
    expect(after.account.password).toBe(before.account.password)
  })

  it('отклоняет пароль короче 12 символов', async () => {
    await expect(createOwner(auth, { email: 'short@test.local', password: 'short-pass' })).rejects.toThrow(/12/)
  })
})

describe('регистрация', () => {
  it('POST /sign-up/email отвечает ошибкой и пользователя не создаёт', async () => {
    const email = 'intruder@test.local'
    const res = await post('/sign-up/email', { email, password: PASSWORD, name: 'x' }, { ip: nextIp() })
    expect(res.status).toBe(400)
    expect(await db.select().from(user).where(eq(user.email, email))).toHaveLength(0)
  })
})

describe('вход', () => {
  it('без настроенного TOTP пароль даёт сессию (дальше экран первой настройки)', async () => {
    const res = await post('/sign-in/email', { email: OWNER, password: PASSWORD }, { ip: nextIp() })
    expect(res.status).toBe(200)
    expect(res.headers.getSetCookie().join()).toMatch(/session_token=[^;]+/)
  })

  it('с TOTP пароль не даёт сессию, а просит второй фактор', async () => {
    const res = await post('/sign-in/email', { email: TOTP_USER, password: PASSWORD }, { ip: nextIp() })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ twoFactorRedirect: true, twoFactorMethods: ['totp'] })
    const cookies = res.headers.getSetCookie().join()
    expect(cookies).not.toMatch(/session_token=[^;]+/)
    expect(cookies).toMatch(/two_factor=/)
  })

  it('верный код TOTP после пароля даёт сессию', async () => {
    const ip = nextIp()
    const signIn = await post('/sign-in/email', { email: TOTP_USER, password: PASSWORD }, { ip })
    const res = await post('/two-factor/verify-totp', { code: totpCode(totpURI) }, { ip, cookie: cookieHeader(signIn.headers.getSetCookie()) })
    expect(res.status).toBe(200)
    expect(res.headers.getSetCookie().join()).toMatch(/session_token=[^;]+/)
  })

  it('неверный пароль даёт 401', async () => {
    const res = await post('/sign-in/email', { email: OWNER, password: 'wrong password 1' }, { ip: nextIp() })
    expect(res.status).toBe(401)
  })
})

describe('rate limit: не больше 5 попыток в минуту', () => {
  it('шестая попытка входа с одного IP получает 429 с X-Retry-After, другой IP не задет', async () => {
    const ip = nextIp()
    for (let i = 0; i < 5; i++) {
      expect((await post('/sign-in/email', { email: OWNER, password: `wrong password ${i}` }, { ip })).status).toBe(401)
    }
    const blocked = await post('/sign-in/email', { email: OWNER, password: PASSWORD }, { ip })
    expect(blocked.status).toBe(429)
    const retry = Number(blocked.headers.get('x-retry-after'))
    expect(retry).toBeGreaterThan(10)
    expect(retry).toBeLessThanOrEqual(60)
    expect((await post('/sign-in/email', { email: OWNER, password: 'wrong password x' }, { ip: nextIp() })).status).toBe(401)
  })

  it('шестая проверка кода TOTP с одного IP получает 429', async () => {
    const ip = nextIp()
    const signIn = await post('/sign-in/email', { email: TOTP_USER, password: PASSWORD }, { ip })
    const cookie = cookieHeader(signIn.headers.getSetCookie())
    const wrong = String((Number(totpCode(totpURI)) + 500_000) % 1_000_000).padStart(6, '0')
    for (let i = 0; i < 5; i++) {
      expect((await post('/two-factor/verify-totp', { code: wrong }, { ip, cookie })).status).toBe(401)
    }
    expect((await post('/two-factor/verify-totp', { code: totpCode(totpURI) }, { ip, cookie })).status).toBe(429)
  })

  it('без прокси (TRUSTED_PROXY пуст) подменённый X-Forwarded-For не обходит лимит', async () => {
    const direct = createAuth(db, { secret: process.env.BETTER_AUTH_SECRET!, baseURL: BASE, trustedProxy: '' })
    await pool.query(`delete from rate_limit where key like '127.0.0.1|%'`)
    const signIn = (i: number) =>
      direct.handler(
        new Request(`${BASE}/api/auth/sign-in/email`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': `198.51.100.${i}` },
          body: JSON.stringify({ email: 'nobody@test.local', password: `wrong password ${i}` }),
        }),
      )
    for (let i = 1; i <= 5; i++) expect((await signIn(i)).status).toBe(401)
    expect((await signIn(6)).status).toBe(429)
  })

  it('счётчики хранятся в БД, а не в памяти процесса', async () => {
    const { rows } = await pool.query<{ n: number }>('select count(*)::int as n from rate_limit')
    expect(rows[0].n).toBeGreaterThan(0)
  })
})
