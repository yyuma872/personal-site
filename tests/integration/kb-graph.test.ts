import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { pages, pageTags, tags } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'
import { SECRET_TITLE } from '@/lib/kb'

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
}
beforeEach(async () => {
  guard.fail = null
  await clean()
})
afterAll(async () => {
  await clean()
  await getPool().end()
})

const linkTo = (...ids: string[]) => ids.map((id) => ({ type: 'paragraph', content: [{ type: 'link', href: `/dashboard/knowledge/${id}`, content: [{ type: 'text', text: 'ссылка' }] }] }))
const add = async (title: string, content: unknown[] = [], extra: Partial<typeof pages.$inferInsert> = {}) =>
  (await db.insert(pages).values({ title, content, ...extra }).returning({ id: pages.id }))[0].id
const secret = () => add(SECRET_TITLE, [], { kind: 'secret' })

describe('listBacklinks', () => {
  it('страницы со ссылкой на текущую; упоминание id текстом и сама страница не в счёт', async () => {
    const target = await add('Цель')
    const from = await add('Ссылается', linkTo(target, target))
    await add('Текстом', [{ type: 'paragraph', content: [{ type: 'text', text: `/dashboard/knowledge/${target}` }] }])
    await add('Другая', linkTo(from))
    expect(await kb.listBacklinks(target)).toEqual([{ id: from, title: 'Ссылается', icon: null, kind: 'page' }])
    await db.update(pages).set({ content: linkTo(from) })
    expect((await kb.listBacklinks(from)).map((p) => p.title).sort()).toEqual(['Другая', 'Текстом', 'Цель'])
  })

  it('защищённая запись как цель: названия только у обычных страниц, самих записей в списке нет', async () => {
    const s = await secret()
    const from = await add('Заметка', linkTo(s))
    expect((await kb.listBacklinks(s)).map((p) => p.id)).toEqual([from])
    expect(await kb.listBacklinks(from)).toEqual([])
  })

  it('только владелец и только uuid', async () => {
    await expect(kb.listBacklinks('x')).rejects.toThrow()
    guard.fail = 401
    await expect(kb.listBacklinks(crypto.randomUUID())).rejects.toThrow(OwnerError)
  })
})

describe('getGraph', () => {
  it('страницы, ссылки из content, теги; содержимое наружу не уходит', async () => {
    const s = await secret()
    const b = await add('Б')
    const f = await add('Папка', [], { kind: 'folder' })
    const a = await add('А', linkTo(b, s, crypto.randomUUID()), { parentId: f })
    const [tag] = await db.insert(tags).values({ name: 'метка', color: 'red' }).returning({ id: tags.id })
    await db.insert(pageTags).values({ pageId: a, tagId: tag.id })

    const g = await kb.getGraph()
    expect(g.pages.find((p) => p.id === a)).toEqual({ id: a, kind: 'page', title: 'А', icon: null, parentId: f, tagIds: [tag.id] })
    expect(g.pages.find((p) => p.id === s)).toMatchObject({ kind: 'secret', title: SECRET_TITLE })
    expect(g.links).toEqual([{ source: a, target: b }, { source: a, target: s }])
    expect(g.tags).toEqual([{ id: tag.id, name: 'метка', color: 'red' }])
    expect(JSON.stringify(g)).not.toContain('paragraph')
  })

  it('только владелец', async () => {
    guard.fail = 403
    await expect(kb.getGraph()).rejects.toThrow(OwnerError)
  })
})
