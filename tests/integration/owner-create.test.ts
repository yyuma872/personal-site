import { afterAll, describe, expect, it } from 'vitest'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createAuth } from '@/server/create-auth'
import { beginOwnerTotp, createOwner } from '@/server/owner'
import { totpCode } from '../setup/auth'

// M1b аудита 2b: npm run owner:create настраивает TOTP сам, окна «вход одним паролем» нет.
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const auth = createAuth(drizzle({ client: pool }), { secret: process.env.BETTER_AUTH_SECRET!, baseURL: 'http://localhost:3000', trustedProxy: '' })
afterAll(() => pool.end())

const EMAIL = 'cli-owner@test.local'
const PASSWORD = 'cli owner password'

const sessions = async () =>
  (await pool.query<{ n: number }>(`select count(*)::int n from session s join "user" u on u.id = s.user_id where u.email = $1`, [EMAIL])).rows[0].n

describe('beginOwnerTotp', () => {
  it('выдаёт otpauth-URI и резервные коды, принимает только верный код, после чего пароля мало', async () => {
    await createOwner(auth, { email: EMAIL, password: PASSWORD })
    const setup = await beginOwnerTotp(auth, { email: EMAIL, password: PASSWORD })
    expect(setup.totpURI).toMatch(/^otpauth:\/\/totp\//)
    expect(setup.backupCodes).toHaveLength(10)

    const wrong = String((Number(totpCode(setup.totpURI)) + 500_000) % 1_000_000).padStart(6, '0')
    expect(await setup.confirm(wrong)).toBe(false)
    expect(await setup.confirm(totpCode(setup.totpURI))).toBe(true)

    const { rows } = await pool.query(
      `select u.two_factor_enabled, g.two_factor_enabled_at from "user" u left join auth_guard g on g.user_id = u.id where u.email = $1`,
      [EMAIL],
    )
    expect(rows[0].two_factor_enabled).toBe(true)
    expect(rows[0].two_factor_enabled_at).not.toBeNull()
    // Сессий, выданных скриптом, не остаётся.
    expect(await sessions()).toBe(0)
    // Вход паролем теперь требует второй фактор: сессии нет.
    const signIn = await auth.api.signInEmail({ body: { email: EMAIL, password: PASSWORD } })
    expect(signIn).toMatchObject({ twoFactorRedirect: true })
    expect(await sessions()).toBe(0)
  })

  it('если TOTP уже включён, второй раз не настраивает', async () => {
    await expect(beginOwnerTotp(auth, { email: EMAIL, password: PASSWORD })).rejects.toThrow(/уже/)
  })
})
