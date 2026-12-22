import 'server-only'
import { cache } from 'react'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAuth } from './auth'
import { issuedAfterTotp } from './auth-guard'
import { getDb } from './db/client'
import type { Session } from './create-auth'
import { OwnerError, ownerStatus } from './guard-core'
import { getOwnerEmail } from './owner-email'

export { OwnerError, ownerErrorResponse } from './guard-core'

export const LOGIN_PATH = '/dashboard/login'

// Одна выборка сессии на запрос. headers() первым: страница становится динамической и не пререндерится при сборке.
export const getSession = cache(async () => {
  const h = await headers()
  return getAuth().api.getSession({ headers: h })
})

// Для server actions и route handlers: бросает OwnerError(401 | 403).
export async function requireOwner(): Promise<Session> {
  const session = await getSession()
  const status = ownerStatus(session, await getOwnerEmail())
  if (status) throw new OwnerError(status)
  // Флаг twoFactorEnabled стоит на пользователе, а не на сессии: сессия, выданная одним паролем до включения TOTP, не годится.
  if (!(await issuedAfterTotp(getDb() as unknown as Parameters<typeof issuedAfterTotp>[0], session!.session.token))) throw new OwnerError(403)
  return session!
}

// Для страниц кабинета: вместо исключения уводит на вход (там же шаг первой настройки TOTP).
export async function requireOwnerPage(): Promise<Session> {
  try {
    return await requireOwner()
  } catch (e) {
    if (e instanceof OwnerError) redirect(LOGIN_PATH)
    throw e
  }
}
