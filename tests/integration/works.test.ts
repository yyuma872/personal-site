import { readFile, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { siteSettings, works } from '@/server/db/schema'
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
const { getStorage } = await import('@/server/storage')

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
  await db.delete(siteSettings)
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
const PNG = await sharp({ create: { width: 8, height: 6, channels: 3, background: '#c33' } }).png().toBuffer()
// Сигнатура PNG верная, но это не картинка: без перекодирования такой файл ушёл бы в публичную отдачу как есть.
const FAKE_PNG = Buffer.concat([PNG.subarray(0, 8), Buffer.from('<html><script>alert(1)</script></html>')])
const isWebp = (b: Buffer) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP'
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

  it('deleteWork удаляет все объекты public/works/<id>/, а не только текущую обложку', async () => {
    const a = await actions.createWork(input())
    await upload(a.id, PNG)
    const stray = `public/works/${a.id}/0d6a5b8e-0000-4000-8000-000000000000.webp`
    await getStorage().put(stray, PNG, 'image/webp')
    await getStorage().put(`public/works/other/keep.webp`, PNG, 'image/webp')
    await actions.deleteWork(a.id)
    expect(await getStorage().list(`public/works/${a.id}/`)).toEqual([])
    expect(await getStorage().list('public/works/other/')).toEqual(['public/works/other/keep.webp'])
  })

  it('если файл удалить не удалось: ошибка в лог, запись остаётся, повтор удаляет', async () => {
    const a = await actions.createWork(input())
    await upload(a.id, PNG)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const del = vi.spyOn(getStorage(), 'delete').mockRejectedValueOnce(new Error('s3 down'))
    try {
      await expect(actions.deleteWork(a.id)).rejects.toThrow()
      expect(await ids()).toEqual([a.id])
      expect(log).toHaveBeenCalled()
      expect(String(log.mock.calls[0])).toContain(`public/works/${a.id}/`)
    } finally {
      del.mockRestore()
      log.mockRestore()
    }
    await actions.deleteWork(a.id)
    expect(await ids()).toEqual([])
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
  it('перекодирует в WebP и кладёт в public/works/<id>/<uuid>.webp без шифрования, меняет обложку', async () => {
    const a = await actions.createWork(input())
    revalidate.mockClear()
    const r = await upload(a.id, PNG)
    expect(r.cover).toMatch(new RegExp(`^/media/works/${a.id}/[0-9a-f-]{36}\\.webp$`))
    const bytes = await readFile(path.join(ROOT, r.cover.replace('/media/', 'public/')))
    expect(isWebp(bytes)).toBe(true)
    expect(await sharp(bytes).metadata()).toMatchObject({ format: 'webp', width: 8, height: 6 })
    expect((await listAllWorks())[0].cover).toBe(r.cover)
    expect(revalidate).toHaveBeenCalledWith('works', { expire: 0 })
  })

  it('JPEG с EXIF и GPS после сохранения без метаданных, ширина не больше 2400', async () => {
    const a = await actions.createWork(input())
    const jpeg = await sharp({ create: { width: 3000, height: 20, channels: 3, background: '#39c' } })
      .jpeg()
      .withExif({ IFD0: { Make: 'PhoneMaker', Copyright: 'EXIF-MARKER-42' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '43/1 15/1 0/1' } })
      .toBuffer()
    expect((await sharp(jpeg).metadata()).exif).toBeDefined()
    const r = await upload(a.id, jpeg, 'photo.jpg', 'image/jpeg')
    const bytes = await readFile(path.join(ROOT, r.cover.replace('/media/', 'public/')))
    const meta = await sharp(bytes).metadata()
    expect(meta.format).toBe('webp')
    expect(meta.exif).toBeUndefined()
    expect(meta.xmp).toBeUndefined()
    expect(meta.width).toBe(2400)
    expect(bytes.includes('EXIF-MARKER-42')).toBe(false)
    expect(bytes.includes('PhoneMaker')).toBe(false)
  })

  it('файл с верной сигнатурой, но не картинка, отклоняется', async () => {
    const a = await actions.createWork(input())
    await expect(upload(a.id, FAKE_PNG)).rejects.toThrow()
    expect(await getStorage().list(`public/works/${a.id}/`)).toEqual([])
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
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(isWebp(Buffer.from(await res.arrayBuffer()))).toBe(true)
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
  it('не возвращает удалённые владельцем работы при следующей выкладке', async () => {
    await seedWorks(getPool())
    await actions.deleteWork('w1')
    await seedWorks(getPool())
    expect((await listAllWorks()).map((w) => w.id)).not.toContain('w1')
    await db.delete(works)
    await seedWorks(getPool())
    expect(await listAllWorks()).toEqual([])
  })
  it('база прежней версии (работы есть, отметки нет): удалённое не возвращается', async () => {
    await seedWorks(getPool())
    await db.delete(siteSettings)
    await actions.deleteWork('w2')
    await seedWorks(getPool())
    expect(await listAllWorks()).toHaveLength(SEED_WORKS.length - 1)
  })
})
