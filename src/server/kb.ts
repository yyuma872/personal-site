'use server'

import { and, asc, desc, eq, getTableColumns, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from './db/client'
import { pages } from './db/schema'
import { requireOwner } from './guard'
import { extractPlain } from './kb-text'
import { getStorage } from './storage'

// Server actions базы знаний. Каждая начинается с requireOwner и проверяет вход через zod.
const MAX_CONTENT_BYTES = 1024 * 1024
const DEFAULT_TITLE = 'Без названия'
// Все движения по дереву берут один advisory-lock: две параллельные переносы не могут вместе замкнуть цикл.
const TREE_LOCK = 7_002_001

const pageId = z.string().uuid()
const title = z.string().trim().min(1).max(200)

const createInput = z.object({ parentId: pageId.nullable(), title: title.optional() })
const saveInput = z.object({
  id: pageId,
  version: z.number().int().min(1),
  title,
  icon: z.string().max(32).nullable(),
  cover: z.string().max(500).nullable(),
  content: z
    .array(z.unknown())
    .refine((c) => Buffer.byteLength(JSON.stringify(c)) <= MAX_CONTENT_BYTES, 'страница больше 1 МБ'),
})
const moveInput = z.object({ id: pageId, parentId: pageId.nullable(), position: z.number().int().min(0).max(100_000) })

// Всё, кроме search: вектор клиенту не нужен.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { search: _search, ...pageCols } = getTableColumns(pages)
const treeNode = { id: pages.id, parentId: pages.parentId, title: pages.title, icon: pages.icon, position: pages.position }

export async function listTree() {
  await requireOwner()
  return getDb().select(treeNode).from(pages).orderBy(asc(pages.position), asc(pages.createdAt))
}

export async function getPage(id: unknown) {
  await requireOwner()
  const [row] = await getDb().select(pageCols).from(pages).where(eq(pages.id, pageId.parse(id)))
  return row ?? null
}

export async function createPage(input: unknown) {
  await requireOwner()
  const { parentId, title: t } = createInput.parse(input)
  const db = getDb()
  if (parentId) {
    const [p] = await db.select({ id: pages.id }).from(pages).where(eq(pages.id, parentId))
    if (!p) throw new Error('родительская страница не найдена')
  }
  const siblings = parentId ? eq(pages.parentId, parentId) : isNull(pages.parentId)
  const [row] = await db
    .insert(pages)
    .values({
      parentId,
      title: t ?? DEFAULT_TITLE,
      position: sql`(select coalesce(max(${pages.position}) + 1, 0) from ${pages} where ${siblings})`,
    })
    .returning({ ...treeNode, version: pages.version })
  return row
}

// updated_at ставит БД (now()), а не $onUpdate с JS-временем: часы Node и Postgres не расходятся, порядок «свежие первыми» стабилен.
// Условие version в UPDATE: более старое автосохранение не затирает новое. Ни одной строки: { conflict: true }.
export async function savePage(input: unknown): Promise<{ version: number; updatedAt: Date } | { conflict: true }> {
  await requireOwner()
  const { id, version, title: t, icon, cover, content } = saveInput.parse(input)
  const [row] = await getDb()
    .update(pages)
    .set({ title: t, icon, cover, content, plain: extractPlain(content), version: sql`${pages.version} + 1`, updatedAt: sql`now()` })
    .where(and(eq(pages.id, id), eq(pages.version, version)))
    .returning({ version: pages.version, updatedAt: pages.updatedAt })
  return row ?? { conflict: true }
}

export async function movePage(input: unknown): Promise<void> {
  await requireOwner()
  const { id, parentId, position } = moveInput.parse(input)
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${TREE_LOCK})`)
    const [page] = await tx.select({ id: pages.id }).from(pages).where(eq(pages.id, id))
    if (!page) throw new Error('страница не найдена')
    if (parentId) {
      // От нового родителя вверх: если встретили саму страницу, родитель её потомок (или она сама).
      const up = await tx.execute(sql`
        with recursive up as (
          select id, parent_id from pages where id = ${parentId}
          union all
          select p.id, p.parent_id from pages p join up on p.id = up.parent_id
        )
        select 1 as hit from up where id = ${id}`)
      if (up.rows.length) throw new Error('нельзя перенести страницу в саму себя или в её потомка')
      const [parent] = await tx.select({ id: pages.id }).from(pages).where(eq(pages.id, parentId))
      if (!parent) throw new Error('родительская страница не найдена')
    }
    const siblings = await tx
      .select({ id: pages.id })
      .from(pages)
      .where(and(parentId ? eq(pages.parentId, parentId) : isNull(pages.parentId), sql`${pages.id} <> ${id}`))
      .orderBy(asc(pages.position), asc(pages.createdAt))
    const order = siblings.map((s) => s.id)
    order.splice(Math.min(position, order.length), 0, id)
    for (const [i, sid] of order.entries()) {
      await tx
        .update(pages)
        .set(sid === id ? { parentId, position: i } : { position: i })
        .where(eq(pages.id, sid))
    }
  })
}

// Сначала картинки поддерева в хранилище, потом записи (каскад). Не удалился файл: лог, записи остаются, удаление можно повторить.
export async function deletePage(id: unknown): Promise<void> {
  await requireOwner()
  const root = pageId.parse(id)
  const db = getDb()
  const { rows } = await db.execute<{ id: string }>(sql`
    with recursive sub as (
      select id from pages where id = ${root}
      union all
      select p.id from pages p join sub on p.parent_id = sub.id
    )
    select id from sub`)
  try {
    const storage = getStorage()
    for (const { id: pid } of rows) for (const key of await storage.list(`private/kb/${pid}/`)) await storage.delete(key)
  } catch (e) {
    console.error(`kb: не удалось удалить картинки поддерева ${root}, страницы не удалены`, e)
    throw new Error('не удалось удалить картинки страницы, попробуйте ещё раз')
  }
  await db.delete(pages).where(eq(pages.id, root))
}

// ⟦ и ⟧ вместо HTML-тегов: сниппет остаётся обычным текстом, интерфейс сам решает, как подсветить.
export async function searchPages(q: unknown): Promise<{ id: string; title: string; snippet: string }[]> {
  await requireOwner()
  const query = z.string().trim().max(200).parse(q)
  if (!query) return []
  const { rows } = await getDb().execute<{ id: string; title: string; snippet: string }>(sql`
    select id, title,
      ts_headline('russian', coalesce(nullif(plain, ''), title), websearch_to_tsquery('russian', ${query}),
        'StartSel=⟦, StopSel=⟧, MaxFragments=1, MinWords=5, MaxWords=25') as snippet
    from pages
    where search @@ websearch_to_tsquery('russian', ${query})
    order by ts_rank(search, websearch_to_tsquery('russian', ${query})) desc, updated_at desc
    limit 20`)
  return rows
}

export async function recentPages(limit: unknown) {
  await requireOwner()
  const n = z.number().int().min(1).max(50).parse(limit)
  return getDb()
    .select({ ...treeNode, updatedAt: pages.updatedAt })
    .from(pages)
    .orderBy(desc(pages.updatedAt))
    .limit(n)
}
