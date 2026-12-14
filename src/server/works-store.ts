import 'server-only'
import { asc, eq, sql } from 'drizzle-orm'
import type { Work } from '@/content/works'
import type { z } from 'zod'
import { defaultCover, type workInput } from '@/lib/works'
import { getDb } from './db/client'
import { works } from './db/schema'

// Операции с работами без проверки прав: её делают вызывающие (server actions). Порядок списка = порядок на сайте.

type Row = typeof works.$inferSelect
export type WorkFields = z.output<typeof workInput>

export class WorkNotFound extends Error {
  constructor() {
    super('работа не найдена')
    this.name = 'WorkNotFound'
  }
}

const toWork = (r: Row): Work => ({
  id: r.id,
  type: r.type,
  title: r.title,
  summary: r.summary,
  cover: r.cover,
  year: r.year,
  stack: r.stack,
  link: r.link ?? undefined,
  showOnSite: r.showOnSite,
})

const values = (f: WorkFields) => ({ type: f.type, title: f.title, summary: f.summary, year: f.year, stack: f.stack, link: f.link ?? null, showOnSite: f.showOnSite })

// Все работы, включая скрытые: публичные страницы фильтруют по showOnSite, кабинет показывает всё.
export async function listAllWorks(): Promise<Work[]> {
  const rows = await getDb().select().from(works).orderBy(asc(works.position), asc(works.createdAt))
  return rows.map(toWork)
}

export async function insertWork(f: WorkFields): Promise<Work> {
  const [row] = await getDb()
    .insert(works)
    .values({ ...values(f), cover: defaultCover(f.type), position: sql`(select coalesce(max(${works.position}), -1) + 1 from ${works})` })
    .returning()
  return toWork(row)
}

export async function patchWork(id: string, f: WorkFields): Promise<Work> {
  const [row] = await getDb().update(works).set(values(f)).where(eq(works.id, id)).returning()
  if (!row) throw new WorkNotFound()
  return toWork(row)
}

export async function setWorkShown(id: string, on: boolean): Promise<void> {
  const rows = await getDb().update(works).set({ showOnSite: on }).where(eq(works.id, id)).returning({ id: works.id })
  if (!rows.length) throw new WorkNotFound()
}

export async function getWorkCover(id: string): Promise<string> {
  const [row] = await getDb().select({ cover: works.cover }).from(works).where(eq(works.id, id))
  if (!row) throw new WorkNotFound()
  return row.cover
}

export async function setWorkCover(id: string, cover: string): Promise<Work> {
  const [row] = await getDb().update(works).set({ cover }).where(eq(works.id, id)).returning()
  if (!row) throw new WorkNotFound()
  return toWork(row)
}

// Возвращает обложку удалённой работы: вызывающий удалит файл из хранилища.
export async function removeWork(id: string): Promise<string> {
  const [row] = await getDb().delete(works).where(eq(works.id, id)).returning({ cover: works.cover })
  if (!row) throw new WorkNotFound()
  return row.cover
}

// Принимает ровно все id: частичный список не должен незаметно менять порядок остальных.
export async function reorder(ids: string[]): Promise<void> {
  await getDb().transaction(async (tx) => {
    const current = (await tx.select({ id: works.id }).from(works).for('update')).map((r) => r.id)
    if (ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every((i) => current.includes(i))) {
      throw new Error('список должен содержать все работы по одному разу')
    }
    for (const [position, id] of ids.entries()) await tx.update(works).set({ position }).where(eq(works.id, id))
  })
}
