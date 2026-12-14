import { createHmac } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api'
import { symmetricDecrypt } from 'better-auth/crypto'

// Защита входа на уровне аккаунта (security-ревью задачи 3, пункты OPEN 1 и 2). Лимит по IP в Better Auth обходится
// подменой X-Forwarded-For, поэтому два счётчика живут в БД (таблица auth_guard) и от IP не зависят:
//  1) 10 неудачных паролей подряд: вход паролем закрыт на 15 минут, успешный вход обнуляет счётчик;
//  2) код TOTP принимается один раз: хранится последний принятый шаг, тот же и более ранние шаги отклоняются.
// Расширения .ts в импортах: модуль грузят и приложение, и скрипты node без сборки.

export const LOGIN_MAX_FAILURES = 10
export const LOGIN_LOCK_SECONDS = 15 * 60

// Должны совпадать с настройками плагина twoFactor (по умолчанию 6 цифр, шаг 30 с, окно ±1 шаг).
const TOTP_PERIOD_MS = 30_000
const TOTP_DIGITS = 6
const TOTP_WINDOW = 1

function hotp(key: Buffer, counter: number): string {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(counter))
  const h = createHmac('sha1', key).update(msg).digest()
  const o = h[h.length - 1] & 15
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0')
}

// Шаг (номер 30-секундного интервала), которому соответствует код, или null. Секрет Better Auth используется как строка UTF-8.
// Самый поздний совпавший шаг: именно он станет «последним принятым».
export function totpStepOf(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d+$/.test(code) || code.length !== TOTP_DIGITS) return null
  const key = Buffer.from(secret, 'utf8')
  const current = Math.floor(now / TOTP_PERIOD_MS)
  let match: number | null = null
  for (let step = current - TOTP_WINDOW; step <= current + TOTP_WINDOW; step++) {
    if (hotp(key, step) === code) match = step
  }
  return match
}

type Db = NodePgDatabase<Record<string, unknown>>
type Rows<T> = { rows: T[] }

const normEmail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : null)

const tooMany = (retryAfter: number) =>
  new APIError(
    'TOO_MANY_REQUESTS',
    { message: 'Слишком много неудачных попыток. Вход закрыт на 15 минут.', code: 'ACCOUNT_TEMPORARILY_LOCKED' },
    { 'X-Retry-After': String(retryAfter) },
  )

export function createAuthHooks(db: Db) {
  const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q) as unknown as Rows<T>).rows

  async function lockedFor(email: string): Promise<number> {
    const r = await rows<{ left: number }>(sql`
      select ceil(extract(epoch from (g.locked_until - now())))::int as left
      from auth_guard g join "user" u on u.id = g.user_id
      where lower(u.email) = ${email} and g.locked_until > now()`)
    return r[0]?.left ?? 0
  }

  // Одним оператором, чтобы параллельные попытки не теряли счёт. После окончания блокировки счёт идёт с единицы.
  // Для несуществующей почты строки не появляется (join с user): таблицу нельзя раздуть перебором адресов.
  async function recordFailure(email: string) {
    await db.execute(sql`
      insert into auth_guard (user_id, failed_logins, locked_until)
      select id, 1, case when 1 >= ${LOGIN_MAX_FAILURES} then now() + make_interval(secs => ${LOGIN_LOCK_SECONDS}) end
      from "user" where lower(email) = ${email}
      on conflict (user_id) do update set
        failed_logins = case when auth_guard.locked_until is not null and auth_guard.locked_until <= now() then 1 else auth_guard.failed_logins + 1 end,
        locked_until = case
          when (case when auth_guard.locked_until is not null and auth_guard.locked_until <= now() then 1 else auth_guard.failed_logins + 1 end) >= ${LOGIN_MAX_FAILURES}
          then now() + make_interval(secs => ${LOGIN_LOCK_SECONDS}) end,
        updated_at = now()`)
  }

  async function recordSuccess(email: string) {
    await db.execute(sql`
      update auth_guard set failed_logins = 0, locked_until = null, updated_at = now()
      where user_id = (select id from "user" where lower(email) = ${email}) and (failed_logins <> 0 or locked_until is not null)`)
  }

  // Занимает шаг: true, если он новее последнего принятого. Условный upsert атомарен, два одновременных запроса с одним кодом не пройдут оба.
  async function claimTotpStep(userId: string, step: number): Promise<boolean> {
    const r = await rows<{ user_id: string }>(sql`
      insert into auth_guard (user_id, totp_last_step) values (${userId}, ${step})
      on conflict (user_id) do update set totp_last_step = excluded.totp_last_step, updated_at = now()
      where auth_guard.totp_last_step is null or auth_guard.totp_last_step < excluded.totp_last_step
      returning user_id`)
    return r.length === 1
  }

  const before = createAuthMiddleware(async (ctx) => {
    if (ctx.path === '/sign-in/email') {
      const email = normEmail((ctx.body as { email?: unknown } | undefined)?.email)
      const left = email ? await lockedFor(email) : 0
      if (left > 0) throw tooMany(left)
      return
    }
    if (ctx.path === '/two-factor/verify-totp') {
      const code = (ctx.body as { code?: unknown } | undefined)?.code
      if (typeof code !== 'string') return
      const userId = await twoFactorUserId(ctx)
      if (!userId) return
      const row = await ctx.context.adapter.findOne<{ secret: string }>({ model: 'twoFactor', where: [{ field: 'userId', value: userId }] })
      if (!row) return
      const secret = await symmetricDecrypt({ key: ctx.context.secretConfig, data: row.secret })
      const step = totpStepOf(secret, code)
      // Код не подходит ни к одному шагу: пусть отвечает Better Auth (неверный код, счётчики ошибок).
      if (step === null) return
      if (!(await claimTotpStep(userId, step))) {
        throw new APIError('UNAUTHORIZED', { message: 'Код уже использован. Дождитесь следующего.', code: 'INVALID_CODE' })
      }
    }
  })

  const after = createAuthMiddleware(async (ctx) => {
    if (ctx.path !== '/sign-in/email') return
    const email = normEmail((ctx.body as { email?: unknown } | undefined)?.email)
    if (!email) return
    const returned = ctx.context.returned
    if (!isAPIError(returned)) return recordSuccess(email)
    // Только неверные учётные данные; ошибки разбора запроса (400) и лимита (429) не считаются.
    if (returned.statusCode === 401) return recordFailure(email)
  })

  return { before, after }
}

// Пользователь, чей код проверяется: по сессии (первая настройка) или по cookie two_factor (вход после пароля).
async function twoFactorUserId(ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0]): Promise<string | null> {
  const session = await getSessionFromCtx(ctx)
  if (session) return session.user.id
  const cookie = ctx.context.createAuthCookie('two_factor')
  const signed = await ctx.getSignedCookie(cookie.name, ctx.context.secret)
  if (!signed) return null
  const v = await ctx.context.internalAdapter.findVerificationValue(signed)
  return v && new Date(v.expiresAt).getTime() > Date.now() ? v.value : null
}
