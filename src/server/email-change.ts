import 'server-only'
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { symmetricDecrypt } from 'better-auth/crypto'
import { and, eq, gt, lt, ne, sql } from 'drizzle-orm'
import { getEnv } from '@/env'
import { getAuth } from './auth'
import { createAccountGuard, totpStepOf } from './auth-guard'
import { notifyOwner } from './bot/notify'
import { getDb } from './db/client'
import { emailChange, session, siteSettings, user } from './db/schema'
import { currentMailMode, sendMail } from './mail'
import { OWNER_EMAIL_KEY } from './owner-email'

// Смена почты владельца: пароль и код TOTP → код на новую почту → подтверждение. Права проверяет вызывающий (settings.ts).

const CODE_TTL_MS = 10 * 60_000
const CODE_ATTEMPTS = 5
const PER_MINUTE = 5

export type EmailResult = { ok: true; email: string } | { ok: false; error: string }
const fail = (error: string): EmailResult => ({ ok: false, error })

const DENIED = 'Неверный пароль или код.'
const COOLDOWN = 'Письмо можно запросить не чаще раза в минуту.'
const DEAD_CODE = 'Код недействителен или истёк. Запросите новый.'
const TAKEN = 'Эта почта уже занята.'

const hmac = (userId: string, email: string, code: string) =>
  createHmac('sha256', getEnv().BETTER_AUTH_SECRET).update(`${userId}:${email}:${code}`).digest('hex')

// 5 запросов в минуту на аккаунт, в БД (общий для всех экземпляров). Таблица та же, что у лимита входа.
async function limited(userId: string): Promise<boolean> {
  const now = Date.now()
  const r = await getDb().execute(sql`
    insert into rate_limit (id, key, count, last_request) values (${randomUUID()}, ${`email-change|${userId}`}, 1, ${now})
    on conflict (key) do update set
      count = case when rate_limit.last_request <= ${now - 60_000} then 1 else rate_limit.count + 1 end,
      last_request = case when rate_limit.last_request <= ${now - 60_000} then ${now} else rate_limit.last_request end
    returning count`)
  return Number(r.rows[0].count) > PER_MINUTE
}

// Пароль — хеш Better Auth, код TOTP — тот же расчёт шага и защита от повтора, что при входе.
async function checkCredentials(owner: { id: string; email: string }, password: string, code: string): Promise<boolean> {
  const ctx = await getAuth().$context
  const found = await ctx.internalAdapter.findUserByEmail(owner.email, { includeAccounts: true })
  const hash = found?.accounts.find((a) => a.providerId === 'credential')?.password
  if (!hash || !(await ctx.password.verify({ hash, password }))) return false
  const row = await ctx.adapter.findOne<{ secret: string }>({ model: 'twoFactor', where: [{ field: 'userId', value: owner.id }] })
  if (!row) return false
  const step = totpStepOf(await symmetricDecrypt({ key: ctx.secretConfig, data: row.secret }), code)
  return step !== null && createAccountGuard(getDb()).claimTotpStep(owner.id, step)
}

export async function getPendingEmail(userId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ email: emailChange.newEmail })
    .from(emailChange)
    .where(and(eq(emailChange.userId, userId), gt(emailChange.expiresAt, sql`now()`), lt(emailChange.attempts, CODE_ATTEMPTS)))
  return row?.email ?? null
}

export async function startEmailChange(
  owner: { id: string; email: string },
  { email, password, code }: { email: string; password: string; code: string },
): Promise<EmailResult> {
  const db = getDb()
  const guard = createAccountGuard(db)
  const current = owner.email.toLowerCase()
  if (currentMailMode() === 'off') return fail('Почта на сервере не настроена, сменить адрес нельзя.')
  if (email === current) return fail('Это уже ваша почта.')
  if (await limited(owner.id)) return fail('Слишком много попыток. Подождите минуту.')
  if ((await guard.lockedFor(current)) > 0) return fail('Слишком много неудачных попыток. Подождите 15 минут.')
  // До проверки пароля: отказ по паузе не должен тратить код TOTP.
  const cooled = sql`${emailChange.sentAt} <= now() - interval '60 seconds'`
  const [recent] = await db.select({ id: emailChange.userId }).from(emailChange).where(and(eq(emailChange.userId, owner.id), sql`not (${cooled})`))
  if (recent) return fail(COOLDOWN)

  if (!(await checkCredentials(owner, password, code))) {
    await guard.recordFailure(current)
    return fail(DENIED)
  }
  await guard.recordSuccess(current)
  const [other] = await db.select({ id: user.id }).from(user).where(sql`lower(${user.email}) = ${email}`)
  if (other) return fail(TAKEN)

  const mailed = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const values = { newEmail: email, codeHmac: hmac(owner.id, email, mailed), expiresAt: new Date(Date.now() + CODE_TTL_MS), attempts: 0 }
  // Новый запрос заменяет прежний. Условие в upsert: из двух одновременных запросов проходит один.
  const saved = await db
    .insert(emailChange)
    .values({ userId: owner.id, ...values })
    .onConflictDoUpdate({ target: emailChange.userId, set: { ...values, sentAt: sql`now()` }, setWhere: cooled })
    .returning({ id: emailChange.userId })
  if (!saved.length) return fail(COOLDOWN)
  try {
    await sendMail({
      to: email,
      subject: 'Код подтверждения новой почты',
      text: `Код для смены почты в кабинете: ${mailed}\n\nОн действует 10 минут. Если вы не меняли почту, просто удалите письмо.`,
    })
  } catch (e) {
    // Текст ошибки SMTP может содержать адреса и логин: в лог только код.
    console.error('email-change: письмо не отправлено', (e as { code?: string }).code ?? '')
    await db.delete(emailChange).where(eq(emailChange.userId, owner.id))
    return fail('Не удалось отправить письмо. Проверьте адрес и попробуйте ещё раз.')
  }
  return { ok: true, email }
}

export async function finishEmailChange(
  owner: { id: string; email: string },
  sessionToken: string,
  code: string,
): Promise<EmailResult> {
  const db = getDb()
  // Попытка списывается тем же оператором, что читает код: перебор не обходит лимит параллельными запросами.
  const [pending] = await db
    .update(emailChange)
    .set({ attempts: sql`${emailChange.attempts} + 1` })
    .where(and(eq(emailChange.userId, owner.id), gt(emailChange.expiresAt, sql`now()`), lt(emailChange.attempts, CODE_ATTEMPTS)))
    .returning({ email: emailChange.newEmail, codeHmac: emailChange.codeHmac })
  if (!pending) return fail(DEAD_CODE)
  if (!timingSafeEqual(Buffer.from(hmac(owner.id, pending.email, code)), Buffer.from(pending.codeHmac))) return fail('Неверный код из письма.')

  try {
    const done = await db.transaction(async (tx) => {
      // Одноразовость: строку забирает только один из одновременных запросов.
      const taken = await tx
        .delete(emailChange)
        .where(and(eq(emailChange.userId, owner.id), eq(emailChange.codeHmac, pending.codeHmac)))
        .returning({ id: emailChange.userId })
      if (!taken.length) return false
      await tx.update(user).set({ email: pending.email, emailVerified: true }).where(eq(user.id, owner.id))
      await tx
        .insert(siteSettings)
        .values({ key: OWNER_EMAIL_KEY, value: pending.email })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value: pending.email } })
      await tx.delete(session).where(and(eq(session.userId, owner.id), ne(session.token, sessionToken)))
      return true
    })
    if (!done) return fail(DEAD_CODE)
  } catch (e) {
    const cause = (e as { cause?: { code?: string } }).cause ?? (e as { code?: string })
    if (cause.code === '23505') return fail(TAKEN)
    throw e
  }
  await announce(owner.email, pending.email)
  return { ok: true, email: pending.email }
}

// Уведомления без кода: на старый адрес и в Telegram. Сбой не отменяет уже сделанную смену.
async function announce(from: string, to: string) {
  const text = `Почта входа в кабинет изменена на ${to}. Другие сессии завершены. Если это были не вы, срочно проверьте доступ к серверу и базе.`
  const results = await Promise.allSettled([
    sendMail({ to: from, subject: 'Почта кабинета изменена', text }),
    notifyOwner('email_change', text),
  ])
  if (results.some((r) => r.status === 'rejected')) console.error('email-change: уведомление о смене почты не доставлено')
}
