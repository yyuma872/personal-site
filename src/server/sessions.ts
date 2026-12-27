'use server'

import { and, desc, eq, gt } from 'drizzle-orm'
import { z } from 'zod'
import { deviceLabel } from '@/lib/device'
import { session } from './db/auth-schema'
import { getDb } from './db/client'
import { requireOwner } from './guard'

// Входы в кабинет: сайт и приложение (desktop/). Сессия читается из базы на каждый запрос (cookieCache выключен),
// поэтому удалённая строка закрывает устройство сразу. Токен сессии наружу не отдаётся, только её id.

export type SessionItem = { id: string; device: string; ip: string | null; createdAt: string; expiresAt: string; current: boolean }

export async function listSessions(): Promise<SessionItem[]> {
  const me = (await requireOwner()).session
  const rows = await getDb()
    .select()
    .from(session)
    .where(and(eq(session.userId, me.userId), gt(session.expiresAt, new Date())))
    .orderBy(desc(session.createdAt))
  return rows
    .map((r) => ({
      id: r.id,
      device: deviceLabel(r.userAgent),
      ip: r.ipAddress || null,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      current: r.id === me.id,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current))
}

export async function closeSession(id: unknown): Promise<SessionItem[]> {
  const me = (await requireOwner()).session
  const parsed = z.string().min(1).max(100).parse(id)
  await getDb().delete(session).where(and(eq(session.userId, me.userId), eq(session.id, parsed)))
  // Своё устройство выходит кнопкой «Выйти»; если всё же закрыли его, список уже недоступен.
  return parsed === me.id ? [] : listSessions()
}

// Вместе с этим устройством.
export async function closeAllSessions(): Promise<void> {
  const me = (await requireOwner()).session
  await getDb().delete(session).where(eq(session.userId, me.userId))
}
