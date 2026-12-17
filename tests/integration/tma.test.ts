import { rm } from 'node:fs/promises'
import path from 'node:path'
import { sign } from '@tma.js/init-data-node'
import sharp from 'sharp'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { botStatus, notifications, pages } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'

const TOKEN = '123456:TEST-TOKEN-abcdefghijklmnop'
process.env.TELEGRAM_BOT_TOKEN = TOKEN
process.env.OWNER_TG_ID = '42'

const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))

const inbox = await import('@/server/bot/inbox')
const notesRoute = await import('@/app/api/tma/notes/route')
const filesRoute = await import('@/app/api/tma/files/route')
const feedRoute = await import('@/app/api/tma/feed/route')
const readRoute = await import('@/app/api/tma/feed/read/route')
const inboxFileRoute = await import('@/app/api/inbox/files/[...key]/route')
const { tmaLimiter } = await import('@/server/tma-route')
const { getStorage } = await import('@/server/storage')

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
afterAll(async () => {
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})
beforeEach(async () => {
  guard.fail = null
  tmaLimiter.reset()
  await db.delete(pages)
  await db.delete(botStatus)
  await db.delete(notifications)
  await rm(ROOT, { recursive: true, force: true })
})

const auth = (id = 42, authDate = new Date()) => `tma ${sign({ user: { id, first_name: 'X' } }, TOKEN, authDate)}`
const json = (url: string, body: unknown, authorization: string | null = auth()) =>
  new Request(`http://localhost${url}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) }, body: JSON.stringify(body) })
const upload = (file: File, authorization: string | null = auth()) => {
  const fd = new FormData()
  fd.set('file', file)
  return new Request('http://localhost/api/tma/files', { method: 'POST', headers: authorization ? { authorization } : {}, body: fd })
}
const blocks = async () => {
  const id = await inbox.getInboxPageId()
  const [p] = await db.select().from(pages).where(eq(pages.id, id))
  return p.content as { type: string; props: Record<string, unknown>; content?: { text?: string; href?: string }[] }[]
}
const text = (b: { content?: { text?: string }[] }) => (b.content ?? []).map((c) => c.text ?? '').join('')

describe('POST /api/tma/notes', () => {
  it('подпись владельца: заметка с тегом попадает во «Входящие»', async () => {
    const res = await notesRoute.POST(json('/api/tma/notes', { text: 'позвонить', tag: 'идея' }))
    expect(res.status).toBe(200)
    const [b] = await blocks()
    expect(text(b)).toContain('#идея позвонить')
  })
  it('без заголовка 401, чужой id 403, просроченный auth_date 401; во «Входящие» ничего', async () => {
    expect((await notesRoute.POST(json('/api/tma/notes', { text: 'x' }, null))).status).toBe(401)
    expect((await notesRoute.POST(json('/api/tma/notes', { text: 'x' }, auth(7)))).status).toBe(403)
    expect((await notesRoute.POST(json('/api/tma/notes', { text: 'x' }, auth(42, new Date(Date.now() - 2 * 3600_000))))).status).toBe(401)
    expect(await blocks()).toHaveLength(0)
  })
  it('пустой текст, длиннее 4000 и неизвестный тег: 400', async () => {
    for (const body of [{ text: '' }, { text: 'a'.repeat(4001) }, { text: 'x', tag: 'прочее' }, {}]) {
      expect((await notesRoute.POST(json('/api/tma/notes', body))).status).toBe(400)
    }
  })
  it('лимит 60 запросов в минуту: дальше 429', async () => {
    let last = 0
    for (let i = 0; i < 61; i++) last = (await notesRoute.POST(json('/api/tma/notes', { text: 'a' }, null))).status
    expect(last).toBe(429)
  })
})

describe('POST /api/tma/files', () => {
  it('фото перекодируется и ложится во «Входящие» картинкой', async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#f00' } }).png().toBuffer()
    const res = await filesRoute.POST(upload(new File([new Uint8Array(png)], 'a.png', { type: 'image/png' })))
    expect(res.status).toBe(200)
    const [b] = await blocks()
    expect(b.type).toBe('image')
    const pageId = await inbox.getInboxPageId()
    const [key] = await getStorage().list(`private/kb/${pageId}/`)
    expect((await sharp(await getStorage().get(key)).metadata()).format).toBe('webp')
  })
  it('PDF по сигнатуре или имени: 415, ничего не сохраняется', async () => {
    const a = await filesRoute.POST(upload(new File(['%PDF-1.7\nx'], 'doc.bin', { type: 'application/octet-stream' })))
    const b = await filesRoute.POST(upload(new File(['hello'], 'doc.PDF', { type: 'text/plain' })))
    for (const r of [a, b]) {
      expect(r.status).toBe(415)
      expect((await r.json()).error).toBe('Документы загружайте через кабинет')
    }
    expect(await getStorage().list('private/inbox/')).toHaveLength(0)
  })
  it('больше 4 МБ: 413', async () => {
    const res = await filesRoute.POST(upload(new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'big.bin')))
    expect(res.status).toBe(413)
  })
  it('обычный файл: ссылка во «Входящих» ведёт на маршрут раздачи, владелец скачивает вложением', async () => {
    const res = await filesRoute.POST(upload(new File(['hello'], 'Заметка.TXT', { type: 'text/plain' })))
    expect(res.status).toBe(200)
    const [b] = await blocks()
    const link = b.content!.find((c) => c.href)!
    expect(link.href).toMatch(/^\/api\/inbox\/files\/[0-9a-f-]{36}\.txt$/)
    expect(JSON.stringify(b.content)).not.toContain('private/inbox')
    const name = link.href!.split('/').pop()!
    const dl = await inboxFileRoute.GET(new Request('http://localhost' + link.href), { params: Promise.resolve({ key: [name] }) })
    expect(dl.status).toBe(200)
    expect(dl.headers.get('content-disposition')).toMatch(/^attachment/)
    expect(dl.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await dl.text()).toBe('hello')
  })
  it('без подписи 401, чужой id 403', async () => {
    expect((await filesRoute.POST(upload(new File(['a'], 'a.txt'), null))).status).toBe(401)
    expect((await filesRoute.POST(upload(new File(['a'], 'a.txt'), auth(7)))).status).toBe(403)
  })
  it('битая картинка с сигнатурой PNG: 400', async () => {
    const res = await filesRoute.POST(upload(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], 'a.png')))
    expect(res.status).toBe(400)
  })
})

describe('GET /api/inbox/files/[...key]', () => {
  const get = (key: string[]) => inboxFileRoute.GET(new Request('http://localhost/x'), { params: Promise.resolve({ key }) })
  it('без входа в кабинет 401/403', async () => {
    guard.fail = 401
    expect((await get(['3f2b8c1e-5a4d-4e9b-8c7a-1d2e3f4a5b6c.txt'])).status).toBe(401)
    guard.fail = 403
    expect((await get(['3f2b8c1e-5a4d-4e9b-8c7a-1d2e3f4a5b6c.txt'])).status).toBe(403)
  })
  it('обход пути и чужие имена: 404, даже если файл есть', async () => {
    await getStorage().put('private/secret.txt', Buffer.from('s'), 'text/plain')
    for (const k of [['..', 'secret.txt'], ['..%2Fsecret.txt'], ['secret.txt'], ['a', 'b']]) expect((await get(k)).status).toBe(404)
  })
  it('нет такого файла: 404', async () => {
    expect((await get(['3f2b8c1e-5a4d-4e9b-8c7a-1d2e3f4a5b6c.txt'])).status).toBe(404)
  })
})

describe('лента уведомлений', () => {
  const feed = (qs = '', authorization: string | null = auth()) =>
    feedRoute.GET(new Request(`http://localhost/api/tma/feed${qs}`, { headers: authorization ? { authorization } : {} }))
  const seed = async () => {
    const t = (n: number) => new Date(Date.UTC(2026, 11, 17, 10, n))
    await db.insert(notifications).values([1, 2, 3].map((n) => ({ kind: 'k', text: `u${n}`, createdAt: t(n) })))
  }
  it('уведомления по убыванию, без подписи 401', async () => {
    await seed()
    expect((await feed('', null)).status).toBe(401)
    expect((await feed('', auth(7))).status).toBe(403)
    const body = await (await feed()).json()
    expect(body.items.map((i: { text: string }) => i.text)).toEqual(['u3', 'u2', 'u1'])
    expect(body.nextCursor).toBeNull()
  })
  it('limit и cursor листают страницами', async () => {
    await seed()
    const p1 = await (await feed('?limit=2')).json()
    expect(p1.items.map((i: { text: string }) => i.text)).toEqual(['u3', 'u2'])
    expect(p1.nextCursor).toBeTruthy()
    const p2 = await (await feed(`?limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`)).json()
    expect(p2.items.map((i: { text: string }) => i.text)).toEqual(['u1'])
  })
  it('плохой cursor или limit: 400; limit выше 30 урезается', async () => {
    expect((await feed('?cursor=вчера')).status).toBe(400)
    expect((await feed('?limit=0')).status).toBe(400)
    expect((await feed('?limit=500')).status).toBe(200)
  })
  it('read отмечает указанные id, остальные не трогает', async () => {
    await seed()
    const items = (await (await feed()).json()).items as { id: string }[]
    const res = await readRoute.POST(json('/api/tma/feed/read', { ids: [items[0].id, items[1].id] }))
    expect(res.status).toBe(200)
    const rows = await db.select().from(notifications)
    expect(rows.filter((r) => r.readAt).length).toBe(2)
    expect((await readRoute.POST(json('/api/tma/feed/read', { ids: ['не-uuid'] }))).status).toBe(400)
    expect((await readRoute.POST(json('/api/tma/feed/read', { ids: [items[2].id] }, auth(7)))).status).toBe(403)
  })
})
