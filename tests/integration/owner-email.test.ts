import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { URI } from 'otpauth'
import { getAuth } from '@/server/auth'
import { getPool } from '@/server/db/client'
import { createOwner } from '@/server/owner'
import { cookieHeader, enableTotp } from '../setup/auth'

// Почта владельца: owner_email из site_settings, иначе OWNER_EMAIL. Охрана настоящая, подменён только next/headers.
const req = vi.hoisted(() => ({ cookie: '' }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ cookie: req.cookie }) }))
const { requireOwner } = await import('@/server/guard')

const auth = getAuth()
const pool = getPool()
const EMAIL = 'moved@test.local'
const PASSWORD = 'owner email password'

beforeAll(async () => {
  await pool.query(`delete from rate_limit where key like '127.0.0.1|%'`)
  await createOwner(auth, { email: EMAIL, password: PASSWORD })
  const uri = await enableTotp(auth, EMAIL, PASSWORD)
  const first = await auth.api.signInEmail({ body: { email: EMAIL, password: PASSWORD }, returnHeaders: true })
  const headers = new Headers({ cookie: cookieHeader(first.headers.getSetCookie()) })
  const verified = await auth.api.verifyTOTP({ body: { code: URI.parse(uri).generate() }, headers, returnHeaders: true })
  req.cookie = cookieHeader(verified.headers.getSetCookie())
})

afterAll(async () => {
  await pool.query(`delete from site_settings where key = 'owner_email'`)
  await pool.query('delete from "user" where email = $1', [EMAIL])
  await pool.end()
})

const set = (value: string) =>
  pool.query(`insert into site_settings (key, value) values ('owner_email', $1::jsonb) on conflict (key) do update set value = excluded.value`, [JSON.stringify(value)])

describe('requireOwner и owner_email', () => {
  it('без записи действует OWNER_EMAIL: чужая сессия 403', async () => {
    await expect(requireOwner()).rejects.toMatchObject({ status: 403 })
  })
  it('с записью пускает только эту почту', async () => {
    await set(EMAIL)
    await expect(requireOwner()).resolves.toMatchObject({ user: { email: EMAIL } })
    await set('someone@test.local')
    await expect(requireOwner()).rejects.toMatchObject({ status: 403 })
  })
})
