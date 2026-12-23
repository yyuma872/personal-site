import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb, getPool } from '@/server/db/client'
import { pages, pageTags, siteSettings, tags } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'

const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))

const kb = await import('@/server/kb')

const db = getDb()
const clean = async () => {
  await db.delete(pages)
  await db.delete(tags)
  await db.delete(siteSettings).where(eq(siteSettings.key, 'kb_sort'))
}
beforeEach(async () => {
  guard.fail = null
  await clean()
})
afterAll(async () => {
  await clean()
  await getPool().end()
})

const node = async (id: string) => (await kb.listTree()).find((n) => n.id === id)!

describe('папки', () => {
  it('createPage: вид по умолчанию page, папка со своим названием', async () => {
    const f = await kb.createPage({ parentId: null, kind: 'folder' })
    const p = await kb.createPage({ parentId: f.id })
    expect(f).toMatchObject({ kind: 'folder', title: 'Новая папка', tagIds: [] })
    expect(p).toMatchObject({ kind: 'page', title: 'Без названия' })
    expect(await node(f.id)).toMatchObject({ kind: 'folder', createdAt: expect.any(Date), updatedAt: expect.any(Date), tagIds: [] })
  })

  it('secret через createPage не создать', async () => {
    await expect(kb.createPage({ parentId: null, kind: 'secret' })).rejects.toThrow()
    expect(await db.select().from(pages)).toHaveLength(0)
  })

  it('recentPages не отдаёт папки', async () => {
    await kb.createPage({ parentId: null, kind: 'folder' })
    const p = await kb.createPage({ parentId: null })
    expect((await kb.recentPages(10)).map((x) => x.id)).toEqual([p.id])
  })

  it('movePage не меняет дату изменения ни у кого', async () => {
    const a = await kb.createPage({ parentId: null })
    const b = await kb.createPage({ parentId: null })
    const f = await kb.createPage({ parentId: null, kind: 'folder' })
    const before = new Map((await kb.listTree()).map((n) => [n.id, n.updatedAt.getTime()]))
    await kb.movePage({ id: b.id, parentId: null, position: 0 })
    await kb.movePage({ id: a.id, parentId: f.id, position: 0 })
    for (const n of await kb.listTree()) expect(n.updatedAt.getTime()).toBe(before.get(n.id))
    expect((await node(a.id)).parentId).toBe(f.id)
  })
})

describe('теги', () => {
  it('createTag: обрезает пробелы, не плодит дубли без учёта регистра, цвет из набора', async () => {
    const a = await kb.createTag({ name: '  Работа ' })
    const b = await kb.createTag({ name: 'РАБОТА' })
    expect(a.name).toBe('Работа')
    expect(b.id).toBe(a.id)
    expect(await kb.listTags()).toEqual([a])
    await expect(kb.createTag({ name: ' ' })).rejects.toThrow()
    await expect(kb.createTag({ name: 'я'.repeat(41) })).rejects.toThrow()
    await expect(kb.createTag({ name: 'x', color: '#fff' })).rejects.toThrow()
  })

  it('setPageTag: добавить и убрать, повтор не падает, дата изменения страницы не трогается', async () => {
    const p = await kb.createPage({ parentId: null })
    const t = await kb.createTag({ name: 'идея' })
    await kb.setPageTag({ pageId: p.id, tagId: t.id, on: true })
    await kb.setPageTag({ pageId: p.id, tagId: t.id, on: true })
    expect((await node(p.id)).tagIds).toEqual([t.id])
    expect((await node(p.id)).updatedAt).toEqual(p.updatedAt)
    await kb.setPageTag({ pageId: p.id, tagId: t.id, on: false })
    expect((await node(p.id)).tagIds).toEqual([])
  })

  it('updateTag: переименование и цвет; занятое имя отклоняется', async () => {
    const a = await kb.createTag({ name: 'один' })
    await kb.createTag({ name: 'два' })
    expect(await kb.updateTag({ id: a.id, name: 'Три', color: 'red' })).toEqual({ id: a.id, name: 'Три', color: 'red' })
    expect(await kb.updateTag({ id: a.id, name: 'ДВА' })).toEqual({ taken: true })
    expect(await kb.updateTag({ id: a.id, name: 'три' })).toMatchObject({ name: 'три' })
  })

  it('deleteTag и удаление страницы убирают связи', async () => {
    const p = await kb.createPage({ parentId: null })
    const a = await kb.createTag({ name: 'a' })
    const b = await kb.createTag({ name: 'b' })
    await kb.setPageTag({ pageId: p.id, tagId: a.id, on: true })
    await kb.setPageTag({ pageId: p.id, tagId: b.id, on: true })
    await kb.deleteTag(a.id)
    expect((await node(p.id)).tagIds).toEqual([b.id])
    await kb.deletePage(p.id)
    expect(await db.select().from(pageTags)).toHaveLength(0)
    expect(await kb.listTags()).toHaveLength(1)
  })

  it('searchPages находит по названию тега; % и _ обычные знаки', async () => {
    const p = await kb.createPage({ parentId: null, title: 'Пустая' })
    await kb.createPage({ parentId: null, title: 'Другая' })
    const t = await kb.createTag({ name: 'Бухгалтерия' })
    await kb.setPageTag({ pageId: p.id, tagId: t.id, on: true })
    expect((await kb.searchPages('бухгалт')).map((r) => r.id)).toEqual([p.id])
    expect(await kb.searchPages('%')).toEqual([])
    expect(await kb.searchPages('_')).toEqual([])
  })
})

describe('сортировка', () => {
  it('по умолчанию вручную, выбор сохраняется, чужое значение отклоняется', async () => {
    expect(await kb.getKbSort()).toBe('manual')
    await kb.setKbSort('title')
    await kb.setKbSort('updated')
    expect(await kb.getKbSort()).toBe('updated')
    await expect(kb.setKbSort('random')).rejects.toThrow()
    await db.update(siteSettings).set({ value: 'мусор' }).where(eq(siteSettings.key, 'kb_sort'))
    expect(await kb.getKbSort()).toBe('manual')
  })
})

describe('без владельца', () => {
  it('все новые действия отклоняются', async () => {
    guard.fail = 401
    const id = '00000000-0000-4000-8000-000000000000'
    for (const run of [
      () => kb.listTags(),
      () => kb.createTag({ name: 'x' }),
      () => kb.updateTag({ id, name: 'x' }),
      () => kb.deleteTag(id),
      () => kb.setPageTag({ pageId: id, tagId: id, on: true }),
      () => kb.getKbSort(),
      () => kb.setKbSort('title'),
    ])
      await expect(run()).rejects.toThrow(OwnerError)
  })
})
