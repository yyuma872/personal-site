'use server'

import { count, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { LEAD_STATUSES, type LeadItem, type LeadStatus } from '@/lib/dashboard/leads'
import { getDb } from './db/client'
import { leads } from './db/schema'
import { requireOwner } from './guard'

// Заявки в кабинете. Всё здесь доступно только владельцу; приём с сайта в leads-intake.ts.
type Result = { ok: true } | { ok: false; error: string }
const NOT_FOUND: Result = { ok: false, error: 'Заявка не найдена.' }

export async function listLeads(): Promise<LeadItem[]> {
  await requireOwner()
  // shortcut: без страниц, 500 последних; постраничный вывод, когда заявок станет больше.
  const rows = await getDb().select().from(leads).orderBy(desc(leads.createdAt)).limit(500)
  return rows.map((r) => ({ ...r, consentAt: r.consentAt.toISOString(), createdAt: r.createdAt.toISOString() }))
}

export async function countNewLeads(): Promise<number> {
  await requireOwner()
  const [row] = await getDb().select({ n: count() }).from(leads).where(eq(leads.status, 'new'))
  return row.n
}

export async function setLeadStatus(id: string, status: LeadStatus): Promise<Result> {
  await requireOwner()
  const input = z.object({ id: z.uuid(), status: z.enum(LEAD_STATUSES) }).safeParse({ id, status })
  if (!input.success) return NOT_FOUND
  const rows = await getDb().update(leads).set({ status: input.data.status }).where(eq(leads.id, input.data.id)).returning({ id: leads.id })
  return rows.length ? { ok: true } : NOT_FOUND
}

// Чистка пачкой: спам и законченные обсуждения. Сколько удалено, видно по списку.
export async function deleteClosedLeads(): Promise<Result> {
  await requireOwner()
  await getDb().delete(leads).where(eq(leads.status, 'closed'))
  return { ok: true }
}

export async function deleteLead(id: string): Promise<Result> {
  await requireOwner()
  if (!z.uuid().safeParse(id).success) return NOT_FOUND
  const rows = await getDb().delete(leads).where(eq(leads.id, id)).returning({ id: leads.id })
  return rows.length ? { ok: true } : NOT_FOUND
}
