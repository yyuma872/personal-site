import { rm } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { pages } from '@/server/db/schema'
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
const { getStorage } = await import('@/server/storage')

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
afterAll(async () => {
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})
beforeEach(async () => {
  guard.fail = null
  await db.delete(pages)
  await rm(ROOT, { recursive: true, force: true })
})

const block = (text: string, type = 'paragraph') => ({ id: text, type, content: [{ type: 'text', text, styles: {} }], children: [] })
const PNG = Buffer.from('x')

describe('создание и чтение', () => {
  it('createPage: заголовок по умолчанию, позиции по порядку внутри родителя', async () => {
    const a = await kb.createPage({ parentId: null })
    const b = await kb.createPage({ parentId: null, title: 'Вторая' })
    const c = await kb.createPage({ parentId: a.id, title: 'Дочерняя' })
    expect(a).toMatchObject({ title: 'Без названия', version: 1, position: 0, parentId: null })
    expect(b.position).toBe(1)
    expect(c).toMatchObject({ parentId: a.id, position: 0 })
    // Плоский список: порядок важен только внутри одного родителя, клиент группирует по parentId.
    const byId = (x: { id: string }, y: { id: string }) => x.id.localeCompare(y.id)
    expect((await kb.listTree()).sort(byId)).toMatchObject([
      { id: a.id, parentId: null, title: 'Без названия', icon: null, position: 0 },
      { id: b.id, parentId: null, title: 'Вторая', icon: null, position: 1 },
      { id: c.id, parentId: a.id, title: 'Дочерняя', icon: null, position: 0 },
    ].sort(byId))
  })

  it('getPage возвращает страницу, неизвестный id даёт null, не-uuid отклоняется', async () => {
    const a = await kb.createPage({ parentId: null })
    expect((await kb.getPage(a.id))?.id).toBe(a.id)
    expect(await kb.getPage('00000000-0000-4000-8000-000000000000')).toBeNull()
    await expect(kb.getPage('nope')).rejects.toThrow()
  })

  it('createPage с несуществующим родителем отклоняется', async () => {
    await expect(kb.createPage({ parentId: '00000000-0000-4000-8000-000000000000' })).rejects.toThrow()
  })
})

describe('savePage', () => {
  const save = (a: { id: string; version: number }, over: Record<string, unknown> = {}) =>
    kb.savePage({ id: a.id, version: a.version, title: 'Т', icon: null, cover: null, content: [block('текст')], ...over })

  it('сохраняет, увеличивает версию, считает plain', async () => {
    const a = await kb.createPage({ parentId: null })
    const r = await save(a, { icon: '📘' })
    expect(r).toMatchObject({ version: 2 })
    expect('updatedAt' in r && r.updatedAt).toBeInstanceOf(Date)
    const p = await kb.getPage(a.id)
    expect(p).toMatchObject({ title: 'Т', icon: '📘', plain: 'текст', version: 2 })
  })

  it('старая версия не перезаписывает новую: conflict', async () => {
    const a = await kb.createPage({ parentId: null })
    await save(a, { title: 'новое' })
    expect(await save(a, { title: 'старое' })).toEqual({ conflict: true })
    expect((await kb.getPage(a.id))?.title).toBe('новое')
  })

  it('неизвестный id даёт conflict, ввод проверяется, контент до 1 МБ', async () => {
    expect(await save({ id: '00000000-0000-4000-8000-000000000000', version: 1 })).toEqual({ conflict: true })
    const a = await kb.createPage({ parentId: null })
    await expect(save(a, { title: '' })).rejects.toThrow()
    await expect(save(a, { content: 'не массив' })).rejects.toThrow()
    await expect(save(a, { content: [block('x'.repeat(1024 * 1024))] })).rejects.toThrow()
    expect((await kb.getPage(a.id))?.version).toBe(1)
  })
})

describe('movePage', () => {
  it('переносит и пересчитывает позиции у нового родителя', async () => {
    const a = await kb.createPage({ parentId: null, title: 'a' })
    const b = await kb.createPage({ parentId: null, title: 'b' })
    const c = await kb.createPage({ parentId: a.id, title: 'c' })
    await kb.movePage({ id: b.id, parentId: a.id, position: 0 })
    const tree = await kb.listTree()
    const kids = tree.filter((n) => n.parentId === a.id).map((n) => n.id)
    expect(kids).toEqual([b.id, c.id])
    expect(tree.find((n) => n.id === b.id)?.position).toBe(0)
    expect(tree.find((n) => n.id === c.id)?.position).toBe(1)
  })

  it('перенос в корень и внутри родителя меняют порядок', async () => {
    const a = await kb.createPage({ parentId: null, title: 'a' })
    const b = await kb.createPage({ parentId: null, title: 'b' })
    const c = await kb.createPage({ parentId: null, title: 'c' })
    await kb.movePage({ id: c.id, parentId: null, position: 0 })
    expect((await kb.listTree()).map((n) => n.id)).toEqual([c.id, a.id, b.id])
    const d = await kb.createPage({ parentId: a.id })
    await kb.movePage({ id: d.id, parentId: null, position: 99 })
    expect((await kb.listTree()).map((n) => n.id)).toEqual([c.id, a.id, b.id, d.id])
  })

  it('перенос в себя и в потомка отклоняется, дерево не меняется', async () => {
    const a = await kb.createPage({ parentId: null })
    const b = await kb.createPage({ parentId: a.id })
    const c = await kb.createPage({ parentId: b.id })
    const before = await kb.listTree()
    await expect(kb.movePage({ id: a.id, parentId: a.id, position: 0 })).rejects.toThrow()
    await expect(kb.movePage({ id: a.id, parentId: c.id, position: 0 })).rejects.toThrow()
    expect(await kb.listTree()).toEqual(before)
  })

  it('неизвестная страница или родитель отклоняются', async () => {
    const a = await kb.createPage({ parentId: null })
    const ghost = '00000000-0000-4000-8000-000000000000'
    await expect(kb.movePage({ id: ghost, parentId: null, position: 0 })).rejects.toThrow()
    await expect(kb.movePage({ id: a.id, parentId: ghost, position: 0 })).rejects.toThrow()
  })
})

describe('deletePage', () => {
  it('каскадно удаляет поддерево и картинки под private/kb/<id>/, чужие остаются', async () => {
    const a = await kb.createPage({ parentId: null })
    const b = await kb.createPage({ parentId: a.id })
    const other = await kb.createPage({ parentId: null })
    const st = getStorage()
    await st.put(`private/kb/${a.id}/1.webp`, PNG, 'image/webp')
    await st.put(`private/kb/${b.id}/2.webp`, PNG, 'image/webp')
    await st.put(`private/kb/${other.id}/3.webp`, PNG, 'image/webp')
    await kb.deletePage(a.id)
    expect((await kb.listTree()).map((n) => n.id)).toEqual([other.id])
    expect(await st.list(`private/kb/${a.id}/`)).toEqual([])
    expect(await st.list(`private/kb/${b.id}/`)).toEqual([])
    expect(await st.list(`private/kb/${other.id}/`)).toHaveLength(1)
  })

  it('если файл удалить не удалось: лог, записи остаются, повтор удаляет', async () => {
    const a = await kb.createPage({ parentId: null })
    await getStorage().put(`private/kb/${a.id}/1.webp`, PNG, 'image/webp')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const del = vi.spyOn(getStorage(), 'delete').mockRejectedValueOnce(new Error('s3 down'))
    try {
      await expect(kb.deletePage(a.id)).rejects.toThrow()
      expect(await kb.listTree()).toHaveLength(1)
      expect(log).toHaveBeenCalled()
    } finally {
      del.mockRestore()
      log.mockRestore()
    }
    await kb.deletePage(a.id)
    expect(await kb.listTree()).toEqual([])
  })
})

describe('поиск и недавние', () => {
  it('«запуска» находит «Чек-лист запуска», сниппет из текста, пустой запрос даёт []', async () => {
    const a = await kb.createPage({ parentId: null, title: 'Чек-лист запуска' })
    const b = await kb.createPage({ parentId: null, title: 'Заметки' })
    await kb.savePage({ id: b.id, version: 1, title: 'Заметки', icon: null, cover: null, content: [block('Перед запуском проверить домен')] })
    const found = await kb.searchPages('запуска')
    expect(found.map((r) => r.id).sort()).toEqual([a.id, b.id].sort())
    const hit = found.find((r) => r.id === b.id)!
    expect(hit.snippet).toContain('⟦запуском⟧')
    expect(await kb.searchPages('   ')).toEqual([])
    expect(await kb.searchPages('несуществующее')).toEqual([])
  })

  it('recentPages: свежие первыми, лимит', async () => {
    const a = await kb.createPage({ parentId: null, title: 'a' })
    const b = await kb.createPage({ parentId: null, title: 'b' })
    await kb.savePage({ id: a.id, version: 1, title: 'a2', icon: null, cover: null, content: [] })
    expect((await kb.recentPages(10)).map((p) => p.id)).toEqual([a.id, b.id])
    expect(await kb.recentPages(1)).toHaveLength(1)
    await expect(kb.recentPages(0)).rejects.toThrow()
  })
})

describe('без владельца', () => {
  it('каждое действие отказывает с OwnerError, ничего не меняется', async () => {
    const a = await kb.createPage({ parentId: null })
    guard.fail = 401
    const calls = [
      () => kb.listTree(),
      () => kb.getPage(a.id),
      () => kb.createPage({ parentId: null }),
      () => kb.savePage({ id: a.id, version: 1, title: 'x', icon: null, cover: null, content: [] }),
      () => kb.movePage({ id: a.id, parentId: null, position: 0 }),
      () => kb.deletePage(a.id),
      () => kb.searchPages('x'),
      () => kb.recentPages(5),
    ]
    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(OwnerError)
    guard.fail = null
    expect(await kb.listTree()).toHaveLength(1)
  })
})
