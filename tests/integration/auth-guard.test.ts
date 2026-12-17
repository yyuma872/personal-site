import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createAuth } from '@/server/create-auth'
import { createOwner } from '@/server/owner'
import { cookieHeader, enableTotp, totpCode } from '../setup/auth'

// OPEN 1 (перебор пароля по аккаунту независимо от IP) и OPEN 2 (повтор кода TOTP) из security-ревью задачи 3.
// Вызовы идут через auth.api: лимит по IP (rate limit) живёт в HTTP-обработчике и сюда не вмешивается.

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const db = drizzle({ client: pool })
const auth = createAuth(db, { secret: process.env.BETTER_AUTH_SECRET!, baseURL: 'http://localhost:3000', trustedProxy: '127.0.0.1' })
const PASSWORD = 'correct horse battery'

afterAll(() => pool.end())

const signIn = (email: string, password: string) => auth.api.signInEmail({ body: { email, password } })
const status = (p: Promise<unknown>) => p.then(() => 200, (e: { statusCode?: number }) => e.statusCode ?? 0)

async function failTimes(email: string, n: number) {
  for (let i = 0; i < n; i++) expect(await status(signIn(email, `wrong password ${i}`))).toBe(401)
}

describe('блокировка входа по паролю после 10 неудач подряд', () => {
  const EMAIL = 'lock-a@test.local'
  beforeAll(async () => {
    for (const email of [EMAIL, 'lock-b@test.local', 'lock-c@test.local']) await createOwner(auth, { email, password: PASSWORD })
  })

  it('на 11-й попытке даже верный пароль получает 429, другой аккаунт не задет', async () => {
    await failTimes(EMAIL, 10)
    expect(await status(signIn(EMAIL, PASSWORD))).toBe(429)
    expect(await status(signIn('lock-b@test.local', PASSWORD))).toBe(200)
    const { rows } = await pool.query<{ minutes: number }>(
      `select (extract(epoch from (g.locked_until - now())) / 60)::float8 as minutes from auth_guard g join "user" u on u.id = g.user_id where u.email = $1`,
      [EMAIL],
    )
    expect(rows[0].minutes).toBeGreaterThan(14)
    expect(rows[0].minutes).toBeLessThanOrEqual(15)
  })

  it('9 неудач не блокируют, успешный вход обнуляет счётчик', async () => {
    const email = 'lock-b@test.local'
    await failTimes(email, 9)
    expect(await status(signIn(email, PASSWORD))).toBe(200)
    await failTimes(email, 9)
    expect(await status(signIn(email, PASSWORD))).toBe(200)
  })

  it('после 15 минут вход снова возможен', async () => {
    const email = 'lock-c@test.local'
    await failTimes(email, 10)
    expect(await status(signIn(email, PASSWORD))).toBe(429)
    await pool.query(`update auth_guard set locked_until = now() - interval '1 second' where user_id = (select id from "user" where email = $1)`, [email])
    expect(await status(signIn(email, PASSWORD))).toBe(200)
    // Счётчик начат заново: одна неудача не блокирует.
    await failTimes(email, 1)
    expect(await status(signIn(email, PASSWORD))).toBe(200)
  })

  it('неизвестная почта даёт 401 и строк в БД не создаёт', async () => {
    const before = await pool.query('select count(*)::int as n from auth_guard')
    expect(await status(signIn('nobody@test.local', 'whatever password'))).toBe(401)
    const after = await pool.query('select count(*)::int as n from auth_guard')
    expect(after.rows[0].n).toBe(before.rows[0].n)
  })
})

describe('повтор кода TOTP', () => {
  const EMAIL = 'replay@test.local'
  let totpURI = ''
  beforeAll(async () => {
    await createOwner(auth, { email: EMAIL, password: PASSWORD })
    totpURI = await enableTotp(auth, EMAIL, PASSWORD)
  })

  // Новый вход паролем даёт свежий вызов (cookie two_factor): так код проверяется как при настоящем входе.
  async function verify(code: string) {
    const res = await auth.api.signInEmail({ body: { email: EMAIL, password: PASSWORD }, returnHeaders: true })
    const headers = new Headers({ cookie: cookieHeader(res.headers.getSetCookie()) })
    return status(auth.api.verifyTOTP({ body: { code }, headers }))
  }

  it('тот же код второй раз даёт отказ, код более раннего шага тоже, следующий шаг принимается', async () => {
    const now = Date.now()
    const next = totpCode(totpURI, now + 30_000)
    const current = totpCode(totpURI, now)
    expect(await verify(next)).toBe(200)
    expect(await verify(next)).toBe(401)
    expect(await verify(current)).toBe(401)
  })
})
