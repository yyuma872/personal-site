import 'server-only'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { symmetricDecrypt } from 'better-auth/crypto'
import { getAuth } from './auth'
import { createAccountGuard, totpStepOf } from './auth-guard'
import { getDb } from './db/client'

// Повторное подтверждение кодом из телефона для действий, которых открытой сессии мало.

// Свежий код TOTP: тот же расчёт шага и защита от повтора, что при входе. Принятый код второй раз не подойдёт.
export async function claimTotpCode(userId: string, code: string): Promise<boolean> {
  const ctx = await getAuth().$context
  const row = await ctx.adapter.findOne<{ secret: string }>({ model: 'twoFactor', where: [{ field: 'userId', value: userId }] })
  if (!row) return false
  const step = totpStepOf(await symmetricDecrypt({ key: ctx.secretConfig, data: row.secret }), code)
  return step !== null && createAccountGuard(getDb()).claimTotpStep(userId, step)
}

// Счёт попыток в БД (общий для всех экземпляров), таблица та же, что у лимита входа. true — лимит превышен.
export async function overLimit(key: string, max: number, windowMs = 60_000): Promise<boolean> {
  const now = Date.now()
  const r = await getDb().execute(sql`
    insert into rate_limit (id, key, count, last_request) values (${randomUUID()}, ${key}, 1, ${now})
    on conflict (key) do update set
      count = case when rate_limit.last_request <= ${now - windowMs} then 1 else rate_limit.count + 1 end,
      last_request = case when rate_limit.last_request <= ${now - windowMs} then ${now} else rate_limit.last_request end
    returning count`)
  return Number(r.rows[0].count) > max
}
