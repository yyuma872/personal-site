import 'server-only'
import { cache } from 'react'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getEnv } from '@/env'
import { getAuth } from './auth'
import type { Session } from './create-auth'
import { OwnerError, ownerStatus } from './guard-core'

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
  const status = ownerStatus(session, getEnv().OWNER_EMAIL)
  if (status) throw new OwnerError(status)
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
