import { readFile, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { works } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'

// Охрана подменена (как в documents.test.ts): настоящий 401 проверяет e2e. revalidateTag вне запроса Next не работает.
const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))
const revalidate = vi.hoisted(() => vi.fn())
vi.mock('next/cache', async (orig) => ({ ...(await orig<typeof import('next/cache')>()), revalidateTag: revalidate }))

const actions = await import('@/server/works')
const { listAllWorks } = await import('@/server/works-store')
const { seedWorks } = await import('@/server/works-seed')
const { SEED_WORKS } = await import('@/content/works-seed')
const media = await import('@/app/media/works/[...path]/route')

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
afterAll(async () => {
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})
beforeEach(async () => {
  guard.fail = null
  revalidate.mockClear()
  await db.delete(works)
  await rm(ROOT, { recursive: true, force: true })
})

const input = (over: Record<string, unknown> = {}) => ({
  title: { ru: 'Сайт', en: 'Site' },
  summary: { ru: 'Описание', en: 'Summary' },
  type: 'web',
  year: 2026,
  stack: ['Next.js'],
  link: 'https://example.com',
  showOnSite: true,
  ...over,
})
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('png-body')])
const upload = (id: string, bytes: Buffer, name = 'cover.png', type = 'image/png') => {
  const f = new FormData()
  f.set('id', id)
  f.set('file', new File([new Uint8Array(bytes)], name, { type }))
  return actions.uploadWorkImage(f)
}
const ids = async () => (await listAllWorks()).map((w) => w.id)

describe('createWork / updateWork / setShowOnSite / deleteWork', () => {
  it('создаёт работу в конце списка с обложкой по типу и сбрасывает кэш works', async () => {
    const a = await actions.createWork(input())
    const b = await actions.createWork(input({ type: 'bot', showOnSite: false }))
    expect(await ids()).toEqual([a.id, b.id])
    expect(a.cover).toBe('site-0')
    expect(b.cover).toBe('chat-0')
    expect(b.showOnSite).toBe(false)
    expect(revalidate).toHaveBeenCalledWith('works', { expire: 0 })
  })

  it('отклоняет неверный ввод и ничего не пишет', async () => {
    await expect(actions.createWork(input({ link: 'javascript:alert(1)' }))).rejects.toThrow()
    await expect(actions.createWork(input({ title: { ru: '', en: 'x' } }))).rejects.toThrow()
    expect(await ids()).toEqual([])
    expect(revalidate).not.toHaveBeenCalled()
  })

  it('updateWork меняет поля, неизвестный id даёт ошибку', async () => {
    const a = await actions.createWork(input())
    revalidate.mockClear()
    const u = await actions.updateWork(a.id, input({ title: { ru: 'Новое', en: 'New' }, link: '', type: 'panel' }))
    expect(u.title.ru).toBe('Новое')
    expect(u.link).toBeUndefined()
    expect(u.type).toBe('panel')
    expect(revalidate).toHaveBeenCalledWith('works', { expire: 0 })
    await expect(actions.updateWork('nope', input())).rejects.toThrow()
  })

  it('setShowOnSite переключает отметку и сбрасывает кэш', async () => {
    const a = await actions.createWork(input())
    revalidate.mockClear()
    await actions.setShowOnSite(a.id, false)
    expect((await listAllWorks())[0].showOnSite).toBe(false)
    expect(revalidate).toHaveBeenCalledWith('works', { expire: 0 })
    await expect(actions.setShowOnSite(a.id, 'yes' as never)).rejects.toThrow()
  })

  it('deleteWork удаляет запись и загруженную обложку', async () => {
    const a = await actions.createWork(input())
    const { cover } = await upload(a.id, PNG)
    const file = path.join(ROOT, cover.replace('/media/', 'public/'))
    await stat(file)
    await actions.deleteWork(a.id)
    expect(await ids()).toEqual([])
    await expect(stat(file)).rejects.toThrow()
  })
})

describe('reorderWorks', () => {
  it('сохраняет порядок', async () => {
    const [a, b, c] = [await actions.createWork(input()), await actions.createWork(input()), await actions.createWork(input())]
    revalidate.mockClear()
    await actions.reorderWorks([c.id, a.id, b.id])
    expect(await ids()).toEqual([c.id, a.id, b.id])
    expect(revalidate).toHaveBeenCalledWith('works', { expire: 0 })
  })

  it('неполный список, дубль и чужой id отклоняются, порядок не меняется', async () => {
    const [a, b] = [await actions.createWork(input()), await actions.createWork(input())]
    for (const bad of [[b.id], [b.id, b.id], [b.id, a.id, 'x1'], [b.id, 'x1']]) {
      await expect(actions.reorderWorks(bad)).rejects.toThrow()
    }
    expect(await ids()).toEqual([a.id, b.id])
  })
})

describe('uploadWorkImage', () => {
  it('кладёт файл в public/works/<id>/<uuid>.png без шифрования и меняет обложку', async () => {
    const a = await actions.createWork(input())
    revalidate.mockClear()
    const r = await upload(a.id, PNG)
    expect(r.cover).toMatch(new RegExp(`^/media/works/${a.id}/[0-9a-f-]{36}\\.png$`))
    const bytes = await readFile(path.join(ROOT, r.cover.replace('/media/', 'public/')))
    expect(bytes.equals(PNG)).toBe(true)
    expect((await listAllWorks())[0].cover).toBe(r.cover)
    expect(revalidate).toHaveBeenCalledWith('works', { expire: 0 })
  })

  it('новая загрузка заменяет и удаляет прежний файл', async () => {
    const a = await actions.createWork(input())
    const first = await upload(a.id, PNG)
    const second = await upload(a.id, PNG)
    expect(second.cover).not.toBe(first.cover)
    await expect(stat(path.join(ROOT, first.cover.replace('/media/', 'public/')))).rejects.toThrow()
  })

  it('тип проверяется по сигнатуре, размер не больше 4 МБ', async () => {
    const a = await actions.createWork(input())
    await expect(upload(a.id, Buffer.from('GIF89a......'), 'a.png', 'image/png')).rejects.toThrow()
    await expect(upload(a.id, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'a.svg', 'image/svg+xml')).rejects.toThrow()
    await expect(upload(a.id, Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]))).rejects.toThrow()
    await expect(upload('no-such', PNG)).rejects.toThrow()
    expect((await listAllWorks())[0].cover).toBe('site-0')
  })
})

describe('без входа ни одно действие не работает', () => {
  it('OwnerError(401) и ни одной записи', async () => {
    const a = await actions.createWork(input())
    guard.fail = 401
    const calls = [
      () => actions.createWork(input()),
      () => actions.updateWork(a.id, input()),
      () => actions.deleteWork(a.id),
      () => actions.reorderWorks([a.id]),
      () => actions.setShowOnSite(a.id, false),
      () => upload(a.id, PNG),
    ]
    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(OwnerError)
    guard.fail = null
    expect(await ids()).toEqual([a.id])
    expect((await listAllWorks())[0].showOnSite).toBe(true)
  })
})

describe('GET /media/works/[...path]', () => {
  const get = (...path: string[]) => media.GET(new Request('http://x/media/works/' + path.join('/')), { params: Promise.resolve({ path }) })

  it('отдаёт картинку с типом, immutable-кэшем и nosniff', async () => {
    const a = await actions.createWork(input())
    const { cover } = await upload(a.id, PNG)
    const res = await get(...cover.replace('/media/works/', '').split('/'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(Buffer.from(await res.arrayBuffer()).equals(PNG)).toBe(true)
  })

  it('не читает ничего вне public/works/: .., чужие префиксы, закодированные слэши, отсутствующий файл', async () => {
    for (const p of [['..', 'a.png'], ['w1', '..%2F..%2Fdocuments'], ['documents', 'x.png'], ['w1', 'a.svg'], ['w1', 'missing.png']]) {
      expect((await get(...p)).status, p.join('/')).toBe(404)
    }
  })
})

describe('seedWorks', () => {
  it('переносит 10 заглушек и повторный запуск ничего не дублирует и не затирает правки владельца', async () => {
    await seedWorks(getPool())
    await seedWorks(getPool())
    const all = await listAllWorks()
    expect(all.map((w) => w.id)).toEqual(SEED_WORKS.map((w) => w.id))
    expect(all[9]).toMatchObject({ type: 'panel', cover: 'panel-0', year: 2026, showOnSite: true })
    await actions.updateWork('w1', input({ title: { ru: 'Правка', en: 'Edit' } }))
    await seedWorks(getPool())
    expect((await listAllWorks())[0].title.ru).toBe('Правка')
    await seedWorks(getPool(), { overwrite: true })
    expect((await listAllWorks())[0].title.ru).toBe(SEED_WORKS[0].title.ru)
  })
})
