'use server'

import { and, asc, desc, eq, getTableColumns, isNull, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { SORT_MODES, TAG_COLORS, type PageKind, type SortMode, type Tag } from '@/lib/kb'
import type { GraphData } from '@/lib/kb-graph'
import { getDb } from './db/client'
import { pages, pageTags, siteSettings, tags } from './db/schema'
import { requireOwner } from './guard'
import { extractPageLinks, extractPlain } from './kb-text'
import { getStorage } from './storage'

// Server actions базы знаний. Каждая начинается с requireOwner и проверяет вход через zod.
const MAX_CONTENT_BYTES = 1024 * 1024
const DEFAULT_TITLE = 'Без названия'
// Вложенная страница выглядела бы защищённой, а хранилась бы открыто.
const IN_SECRET = 'в защищённой записи не бывает вложенных страниц'
const FOLDER_TITLE = 'Новая папка'
const SORT_KEY = 'kb_sort' // только для кабинета: в публичный кэш настроек не входит
// Все движения по дереву берут один advisory-lock: две параллельные переносы не могут вместе замкнуть цикл.
const TREE_LOCK = 7_002_001

const pageId = z.string().uuid()
const title = z.string().trim().min(1).max(200)

// secret здесь нет намеренно: защищённые страницы создаются только через сейф.
const createInput = z.object({ parentId: pageId.nullable(), title: title.optional(), kind: z.enum(['page', 'folder']).default('page') })
const tagName = z.string().trim().min(1).max(40)
const tagColor = z.enum(TAG_COLORS)
const tagCols = { id: tags.id, name: tags.name, color: tags.color }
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
const treeNode = {
  id: pages.id,
  parentId: pages.parentId,
  title: pages.title,
  icon: pages.icon,
  position: pages.position,
  kind: pages.kind,
  createdAt: pages.createdAt,
  updatedAt: pages.updatedAt,
}
// Имена колонок написаны явно: внутри подзапроса drizzle не добавляет имя таблицы.
const tagIds = sql<string[]>`array(select t.tag_id::text from page_tags t where t.page_id = pages.id order by t.tag_id)`

export async function listTree() {
  await requireOwner()
  return getDb().select({ ...treeNode, tagIds }).from(pages).orderBy(asc(pages.position), asc(pages.createdAt))
}

export async function getPage(id: unknown) {
  await requireOwner()
  const [row] = await getDb().select(pageCols).from(pages).where(eq(pages.id, pageId.parse(id)))
  return row ?? null
}

export async function createPage(input: unknown) {
  await requireOwner()
  const { parentId, title: t, kind } = createInput.parse(input)
  const db = getDb()
  if (parentId) {
    const [p] = await db.select({ kind: pages.kind }).from(pages).where(eq(pages.id, parentId))
    if (!p) throw new Error('родительская страница не найдена')
    if (p.kind === 'secret') throw new Error(IN_SECRET)
  }
  const siblings = parentId ? eq(pages.parentId, parentId) : isNull(pages.parentId)
  const [row] = await db
    .insert(pages)
    .values({
      parentId,
      kind,
      title: t ?? (kind === 'folder' ? FOLDER_TITLE : DEFAULT_TITLE),
      position: sql`(select coalesce(max(${pages.position}) + 1, 0) from ${pages} where ${siblings})`,
    })
    .returning({ ...treeNode, version: pages.version })
  return { ...row, tagIds: [] as string[] }
}

// updated_at ставит БД (now()), а не $onUpdate с JS-временем: часы Node и Postgres не расходятся, порядок «свежие первыми» стабилен.
// Условие version в UPDATE: более старое автосохранение не затирает новое. Ни одной строки: { conflict: true }.
export async function savePage(input: unknown): Promise<{ version: number; updatedAt: Date } | { conflict: true }> {
  await requireOwner()
  const { id, version, title: t, icon, cover, content } = saveInput.parse(input)
  const db = getDb()
  const [row] = await db
    .update(pages)
    .set({ title: t, icon, cover, content, plain: extractPlain(content), version: sql`${pages.version} + 1`, updatedAt: sql`now()` })
    .where(and(eq(pages.id, id), eq(pages.version, version), ne(pages.kind, 'secret')))
    .returning({ version: pages.version, updatedAt: pages.updatedAt })
  if (row) return row
  const [page] = await db.select({ kind: pages.kind }).from(pages).where(eq(pages.id, id))
  if (page?.kind === 'secret') throw new Error('защищённая запись сохраняется только через сейф')
  return { conflict: true }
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
      const [parent] = await tx.select({ kind: pages.kind }).from(pages).where(eq(pages.id, parentId))
      if (!parent) throw new Error('родительская страница не найдена')
      if (parent.kind === 'secret') throw new Error(IN_SECRET)
    }
    const siblings = await tx
      .select({ id: pages.id })
      .from(pages)
      .where(and(parentId ? eq(pages.parentId, parentId) : isNull(pages.parentId), sql`${pages.id} <> ${id}`))
      .orderBy(asc(pages.position), asc(pages.createdAt))
    const order = siblings.map((s) => s.id)
    order.splice(Math.min(position, order.length), 0, id)
    // updatedAt оставляем прежним: перенос не правка, иначе сортировка «недавно изменённые» собьётся у всех соседей.
    const updatedAt = sql`${pages.updatedAt}`
    for (const [i, sid] of order.entries()) {
      await tx
        .update(pages)
        .set(sid === id ? { parentId, position: i, updatedAt } : { position: i, updatedAt })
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
// Совпадение по названию тега — подстрока без учёта регистра (position, а не like: % и _ обычные знаки).
export async function searchPages(q: unknown) {
  await requireOwner()
  const query = z.string().trim().max(200).parse(q)
  if (!query) return []
  const { rows } = await getDb().execute<{ id: string; title: string; icon: string | null; kind: PageKind; snippet: string }>(sql`
    select id, title, icon, kind,
      ts_headline('russian', coalesce(nullif(plain, ''), title), websearch_to_tsquery('russian', ${query}),
        'StartSel=⟦, StopSel=⟧, MaxFragments=1, MinWords=5, MaxWords=25') as snippet
    from pages
    where kind <> 'secret' and (search @@ websearch_to_tsquery('russian', ${query})
      or exists (select 1 from page_tags pt join tags t on t.id = pt.tag_id
        where pt.page_id = pages.id and position(lower(${query}) in lower(t.name)) > 0))
    order by ts_rank(search, websearch_to_tsquery('russian', ${query})) desc, updated_at desc
    limit 20`)
  return rows
}

// Только обычные страницы: у папок и защищённых записей показывать нечего.
export async function recentPages(limit: unknown) {
  await requireOwner()
  const n = z.number().int().min(1).max(50).parse(limit)
  return getDb()
    .select(treeNode)
    .from(pages)
    .where(eq(pages.kind, 'page'))
    .orderBy(desc(pages.updatedAt))
    .limit(n)
}

// Связи не хранятся отдельно: они читаются из content. SQL отсеивает страницы без адреса, разбор блоков проверяет.
export async function listBacklinks(id: unknown) {
  await requireOwner()
  const target = pageId.parse(id).toLowerCase()
  const rows = await getDb()
    .select({ id: pages.id, title: pages.title, icon: pages.icon, kind: pages.kind, content: pages.content })
    .from(pages)
    // У защищённой записи content всегда пуст (check в базе): в списке её не бывает.
    .where(and(ne(pages.id, target), ne(pages.kind, 'secret'), sql`position(${`/dashboard/knowledge/${target}`} in lower(${pages.content}::text)) > 0`))
    .orderBy(sql`lower(${pages.title})`, asc(pages.createdAt))
  return rows.filter((r) => extractPageLinks(r.content).includes(target)).map(({ id, title, icon, kind }) => ({ id, title, icon, kind }))
}

// Граф: узлы и связи без содержимого. Названия берутся из базы, где у защищённой записи оно всегда «Защищённая запись».
export async function getGraph(): Promise<GraphData> {
  await requireOwner()
  const db = getDb()
  const [nodes, linking, allTags] = await Promise.all([
    db
      .select({ id: pages.id, kind: pages.kind, title: pages.title, icon: pages.icon, parentId: pages.parentId, tagIds })
      .from(pages)
      .orderBy(asc(pages.position), asc(pages.createdAt)),
    db
      .select({ id: pages.id, content: pages.content })
      .from(pages)
      .where(sql`position('/dashboard/knowledge/' in ${pages.content}::text) > 0`)
      .orderBy(asc(pages.position), asc(pages.createdAt)),
    listTags(),
  ])
  const known = new Set(nodes.map((n) => n.id))
  const links = linking.flatMap((p) => extractPageLinks(p.content).filter((t) => t !== p.id && known.has(t)).map((target) => ({ source: p.id, target })))
  return { pages: nodes, links, tags: allTags }
}

export async function listTags(): Promise<Tag[]> {
  await requireOwner()
  return (await getDb().select(tagCols).from(tags).orderBy(sql`lower(${tags.name})`)) as Tag[]
}

// Тег с таким именем (без учёта регистра) уже есть: возвращаем его.
export async function createTag(input: unknown): Promise<Tag> {
  await requireOwner()
  const { name, color } = z.object({ name: tagName, color: tagColor.optional() }).parse(input)
  const db = getDb()
  const n = await db.$count(tags)
  await db.insert(tags).values({ name, color: color ?? TAG_COLORS[n % TAG_COLORS.length] }).onConflictDoNothing()
  const [row] = await db.select(tagCols).from(tags).where(sql`lower(${tags.name}) = lower(${name})`)
  return row as Tag
}

export async function updateTag(input: unknown): Promise<Tag | { taken: true }> {
  await requireOwner()
  const { id, ...patch } = z.object({ id: pageId, name: tagName.optional(), color: tagColor.optional() }).parse(input)
  try {
    const [row] = await getDb().update(tags).set(patch).where(eq(tags.id, id)).returning(tagCols)
    if (!row) throw new Error('тег не найден')
    return row as Tag
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === '23505') return { taken: true }
    throw e
  }
}

export async function deleteTag(id: unknown): Promise<void> {
  await requireOwner()
  await getDb().delete(tags).where(eq(tags.id, pageId.parse(id)))
}

export async function setPageTag(input: unknown): Promise<void> {
  await requireOwner()
  const { pageId: page, tagId, on } = z.object({ pageId, tagId: pageId, on: z.boolean() }).parse(input)
  const db = getDb()
  const [target] = await db.select({ kind: pages.kind }).from(pages).where(eq(pages.id, page))
  // Имя тега хранится открыто и рассказало бы, что внутри.
  if (on && target?.kind === 'secret') throw new Error('у защищённой записи нет тегов')
  if (on) await db.insert(pageTags).values({ pageId: page, tagId }).onConflictDoNothing()
  else await db.delete(pageTags).where(and(eq(pageTags.pageId, page), eq(pageTags.tagId, tagId)))
}

export async function getKbSort(): Promise<SortMode> {
  await requireOwner()
  const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, SORT_KEY))
  return z.enum(SORT_MODES).catch('manual').parse(row?.value)
}

export async function setKbSort(mode: unknown): Promise<void> {
  await requireOwner()
  const value = z.enum(SORT_MODES).parse(mode)
  await getDb().insert(siteSettings).values({ key: SORT_KEY, value }).onConflictDoUpdate({ target: siteSettings.key, set: { value } })
}
