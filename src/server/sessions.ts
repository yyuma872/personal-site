'use server'

import { and, desc, eq, gt } from 'drizzle-orm'
import { z } from 'zod'
import { deviceLabel } from '@/lib/device'
import { session } from './db/auth-schema'
import { getDb } from './db/client'
import { requireOwner } from './guard'
import { claimTotpCode, overLimit } from './step-up'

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

// Закрыть чужой вход можно только со свежим кодом из телефона: иначе взломщик с открытым кабинетом выгнал бы владельца.
// Попытки считаются на сессию, а не на аккаунт: перебор взломщика не закрывает эту кнопку владельцу.
const ATTEMPTS = 5
const WINDOW_MS = 15 * 60_000

export type CloseResult = { ok: true; items: SessionItem[] } | { ok: false; error: string }
const fail = (error: string): CloseResult => ({ ok: false, error })

const input = z.object({ code: z.string().regex(/^\d{6}$/), id: z.string().min(1).max(100).optional() })

// Без id закрываются все входы вместе с этим.
export async function closeSessions(raw: unknown): Promise<CloseResult> {
  const me = (await requireOwner()).session
  const parsed = input.safeParse(raw)
  if (!parsed.success) return fail('Введите 6 цифр из приложения на телефоне.')
  const { code, id } = parsed.data
  if (await overLimit(`close-sessions|${me.id}`, ATTEMPTS, WINDOW_MS)) return fail('Слишком много попыток. Подождите 15 минут.')
  if (!(await claimTotpCode(me.userId, code))) return fail('Код не подошёл. Дождитесь нового и введите его.')
  await getDb().delete(session).where(and(eq(session.userId, me.userId), id ? eq(session.id, id) : undefined))
  return { ok: true, items: !id || id === me.id ? [] : await listSessions() }
}
