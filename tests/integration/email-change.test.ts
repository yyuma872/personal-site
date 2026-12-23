import { createHmac } from 'node:crypto'
import { URI } from 'otpauth'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { OwnerError } from '@/server/guard-core'

// Письмо перехватывается: в сеть ничего не уходит.
const mail = vi.hoisted(() => {
  process.env.SMTP_URL = 'smtps://user:secret@smtp.invalid:465'
  process.env.MAIL_FROM = 'site@test.local'
  return { sent: [] as { to: string; subject: string; text: string }[], fail: false }
})
vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: async (m: { to: string; subject: string; text: string }) => {
        if (mail.fail) throw new Error('smtp: 535 bad password secret')
        mail.sent.push(m)
      },
    }),
  },
}))
const who = vi.hoisted(() => ({ id: '', email: '', token: '', fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (who.fail) throw new OwnerError(who.fail)
    return { user: { id: who.id, email: who.email }, session: { token: who.token } }
  },
}))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), unstable_cache: <T>(fn: T) => fn }))

const { getAuth } = await import('@/server/auth')
const { getPool } = await import('@/server/db/client')
const { createOwner } = await import('@/server/owner')
const { enableTotp } = await import('../setup/auth')
const { requestEmailChange, confirmEmailChange } = await import('@/server/settings')

const auth = getAuth()
const pool = getPool()
const PASSWORD = 'email change password'
const OLD = 'mail-old@test.local'
const NEW = 'mail-new@test.local'
let totpURI = ''

const q = async <T>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[]
const one = async <T>(sql: string, params: unknown[] = []) => (await q<T>(sql, params))[0]

beforeAll(async () => {
  await createOwner(auth, { email: OLD, password: PASSWORD })
  totpURI = await enableTotp(auth, OLD, PASSWORD)
  who.id = (await one<{ id: string }>('select id from "user" where email = $1', [OLD])).id
})

afterAll(async () => {
  await pool.query(`delete from site_settings where key = 'owner_email'`)
  await pool.query('delete from "user" where id = $1', [who.id])
  await pool.end()
})

beforeEach(async () => {
  Object.assign(who, { email: OLD, token: 'current-token', fail: null })
  Object.assign(mail, { sent: [], fail: false })
  await pool.query('update "user" set email = $1 where id = $2', [OLD, who.id])
  await pool.query(`delete from site_settings where key = 'owner_email'`)
  await pool.query('delete from email_change')
  await pool.query(`delete from rate_limit where key like 'email-change|%'`)
  await pool.query('update auth_guard set failed_logins = 0, locked_until = null, totp_last_step = null where user_id = $1', [who.id])
  await pool.query('delete from session where user_id = $1', [who.id])
  await pool.query('delete from notifications')
  for (const token of ['current-token', 'other-token']) {
    await pool.query(`insert into session (id, token, user_id, expires_at, updated_at) values ($1, $1, $2, now() + interval '1 day', now())`, [token, who.id])
  }
})

const totp = (shift = 0) => URI.parse(totpURI).generate({ timestamp: Date.now() + shift * 30_000 })
const request = (over: Record<string, unknown> = {}) => requestEmailChange({ email: NEW, password: PASSWORD, code: totp(), ...over })
const mailedCode = () => /\b\d{6}\b/.exec(mail.sent.find((m) => m.to === NEW)!.text)![0]
const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0')
const userEmail = async () => (await one<{ email: string }>('select email from "user" where id = $1', [who.id])).email
const DENIED = { ok: false, error: 'Неверный пароль или код.' }

describe('смена почты: успешный путь', () => {
  it('код уходит на новую почту, в БД только HMAC; подтверждение меняет почту, закрывает другие сессии и уведомляет', async () => {
    expect(await request({ email: ' Mail-New@Test.Local ' })).toEqual({ ok: true, email: NEW })
    expect(mail.sent.map((m) => m.to)).toEqual([NEW])
    const code = mailedCode()
    const row = await one<{ code_hmac: string; new_email: string; left: number }>(
      'select code_hmac, new_email, extract(epoch from expires_at - now())::float8 as left from email_change',
    )
    expect(row.new_email).toBe(NEW)
    expect(row.code_hmac).toBe(createHmac('sha256', process.env.BETTER_AUTH_SECRET!).update(`${who.id}:${NEW}:${code}`).digest('hex'))
    expect(row.left).toBeGreaterThan(590)
    expect(row.left).toBeLessThanOrEqual(600)
    expect(await userEmail()).toBe(OLD)

    expect(await confirmEmailChange({ code })).toEqual({ ok: true, email: NEW })
    expect(await userEmail()).toBe(NEW)
    expect((await one<{ value: string }>(`select value from site_settings where key = 'owner_email'`)).value).toBe(NEW)
    expect((await q<{ token: string }>('select token from session where user_id = $1', [who.id])).map((s) => s.token)).toEqual(['current-token'])
    const notice = mail.sent.filter((m) => m.to === OLD)
    expect(notice).toHaveLength(1)
    expect(notice[0].text).not.toContain(code)
    const [n] = await q<{ text: string }>('select text from notifications')
    expect(n.text).not.toContain(code)
    // Одноразовый: тот же код второй раз не действует.
    expect(await confirmEmailChange({ code })).toMatchObject({ ok: false })
    // Вход по новой почте работает (пароль тот же, дальше второй фактор).
    expect(await auth.api.signInEmail({ body: { email: NEW, password: PASSWORD } })).toMatchObject({ twoFactorRedirect: true })
  })

  it('два одновременных подтверждения: проходит ровно одно', async () => {
    await request()
    const code = mailedCode()
    const res = await Promise.all([confirmEmailChange({ code }), confirmEmailChange({ code })])
    expect(res.filter((r) => r.ok)).toHaveLength(1)
  })
})

describe('смена почты: пароль и второй фактор', () => {
  it('неверный пароль и неверный код отвечают одинаково, письма нет, неудачи идут в блокировку аккаунта', async () => {
    expect(await request({ password: 'wrong password 123' })).toEqual(DENIED)
    expect(await request({ code: wrongCode(totp()) })).toEqual(DENIED)
    expect(mail.sent).toEqual([])
    expect((await one<{ failed_logins: number }>('select failed_logins from auth_guard where user_id = $1', [who.id])).failed_logins).toBe(2)
  })

  it('код TOTP принимается один раз', async () => {
    const code = totp()
    expect(await request({ code })).toMatchObject({ ok: true })
    await pool.query('delete from email_change')
    expect(await request({ code })).toEqual(DENIED)
  })

  it('заблокированный аккаунт не принимает даже верные данные', async () => {
    await pool.query(`update auth_guard set failed_logins = 10, locked_until = now() + interval '10 minutes' where user_id = $1`, [who.id])
    expect(await request()).toMatchObject({ ok: false, error: expect.stringContaining('15 минут') })
    expect(mail.sent).toEqual([])
  })

  it('не больше 5 попыток в минуту', async () => {
    for (let i = 0; i < 5; i++) expect(await request({ password: 'wrong password 123' })).toEqual(DENIED)
    expect(await request()).toMatchObject({ ok: false, error: expect.stringContaining('Слишком много') })
    expect(mail.sent).toEqual([])
  })

  it('неверный ввод и та же почта отклоняются до проверки пароля', async () => {
    for (const over of [{ email: 'not-mail' }, { email: OLD }, { code: '12' }, { password: '' }]) {
      expect(await request(over), JSON.stringify(over)).toMatchObject({ ok: false })
    }
    expect(mail.sent).toEqual([])
    expect(await q('select 1 from email_change')).toEqual([])
  })

  it('без прав владельца ничего не делает', async () => {
    who.fail = 401
    await expect(request()).rejects.toThrow('unauthorized')
    await expect(confirmEmailChange({ code: '123456' })).rejects.toThrow('unauthorized')
  })
})

describe('смена почты: код из письма', () => {
  it('новый запрос не чаще раза в минуту и отменяет прежний код', async () => {
    await request()
    const first = mailedCode()
    expect(await request({ code: totp(1) })).toMatchObject({ ok: false, error: expect.stringContaining('минут') })
    expect(mail.sent).toHaveLength(1)
    await pool.query(`update email_change set sent_at = now() - interval '61 seconds'`)
    mail.sent = []
    expect(await request({ code: totp(1) })).toMatchObject({ ok: true })
    const second = mailedCode()
    if (second !== first) expect(await confirmEmailChange({ code: first })).toMatchObject({ ok: false })
    expect(await confirmEmailChange({ code: second })).toMatchObject({ ok: true })
  })

  it('5 неверных попыток гасят код', async () => {
    await request()
    const code = mailedCode()
    for (let i = 0; i < 5; i++) expect(await confirmEmailChange({ code: wrongCode(code) })).toMatchObject({ ok: false })
    expect(await confirmEmailChange({ code })).toMatchObject({ ok: false })
    expect(await userEmail()).toBe(OLD)
  })

  it('просроченный код не действует', async () => {
    await request()
    await pool.query(`update email_change set expires_at = now() - interval '1 second'`)
    expect(await confirmEmailChange({ code: mailedCode() })).toMatchObject({ ok: false })
    expect(await userEmail()).toBe(OLD)
  })

  it('сбой отправки: нет ожидающего кода и нет текста исключения в ответе', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    mail.fail = true
    const res = await request()
    expect(res).toMatchObject({ ok: false })
    expect(JSON.stringify([res, log.mock.calls])).not.toMatch(/secret|535/)
    expect(await q('select 1 from email_change')).toEqual([])
    log.mockRestore()
  })
})
