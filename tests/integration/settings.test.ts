import { rm } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb, getPool } from '@/server/db/client'
import { siteSettings } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'

const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1', email: 'owner@test.local' }, session: { token: 't' } }
  },
}))
// Вне запроса Next нет ни кэша, ни revalidateTag: кэш сквозной, сброс проверяется вызовом.
const revalidate = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidateTag: revalidate, unstable_cache: <T>(fn: T) => fn }))

const actions = await import('@/server/settings')
const { getOrderLink, getFaviconId } = await import('@/server/site-settings')
const media = await import('@/app/media/site/[file]/route')
const { getStorage } = await import('@/server/storage')
const { getServerState } = await import('@/server/server-state')

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
afterAll(async () => {
  await db.delete(siteSettings)
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})
beforeEach(async () => {
  guard.fail = null
  revalidate.mockClear()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await db.delete(siteSettings)
  await rm(ROOT, { recursive: true, force: true })
})

const setting = async (key: string) => (await db.select().from(siteSettings).where(eq(siteSettings.key, key)))[0]?.value
const put = (key: string, value: unknown) => db.insert(siteSettings).values({ key, value })
const BUST = ['site-settings', { expire: 0 }]

const PNG = await sharp({ create: { width: 100, height: 50, channels: 3, background: '#c33' } }).withExif({ IFD0: { Copyright: 'secret-owner' } }).png().toBuffer()
const upload = (bytes: Buffer, type = 'image/png') => {
  const f = new FormData()
  f.set('file', new File([new Uint8Array(bytes)], 'icon.png', { type }))
  return actions.uploadFavicon(f)
}
const files = () => getStorage().list('public/site/')

describe('ссылка заказа', () => {
  it('telegram: хранит только username и сбрасывает кэш', async () => {
    expect(await actions.saveOrderLink({ kind: 'telegram', value: 'https://t.me/new_name' })).toEqual({ ok: true, link: { kind: 'telegram', username: 'new_name' } })
    expect(await setting('order_link')).toEqual({ kind: 'telegram', username: 'new_name' })
    expect(await getOrderLink()).toEqual({ kind: 'telegram', username: 'new_name' })
    expect(revalidate).toHaveBeenCalledWith(...BUST)
  })

  it('url: только https, повторная запись заменяет', async () => {
    await actions.saveOrderLink({ kind: 'telegram', value: '@first_name' })
    expect(await actions.saveOrderLink({ kind: 'url', value: 'https://forms.example.com/a' })).toMatchObject({ ok: true })
    expect(await getOrderLink()).toEqual({ kind: 'url', url: 'https://forms.example.com/a' })
  })

  it.each([
    { kind: 'url', value: 'javascript:alert(1)' },
    { kind: 'url', value: 'https://u:p@example.com' },
    { kind: 'telegram', value: 'a b' },
    { kind: 'sms', value: 'x' },
    null,
  ])('отклоняет %j и ничего не пишет', async (input) => {
    expect(await actions.saveOrderLink(input)).toMatchObject({ ok: false, error: expect.any(String) })
    expect(await setting('order_link')).toBeUndefined()
    expect(revalidate).not.toHaveBeenCalled()
  })

  it('сброс удаляет запись: прежнее поведение', async () => {
    await actions.saveOrderLink({ kind: 'telegram', value: 'new_name' })
    revalidate.mockClear()
    await actions.resetOrderLink()
    expect(await getOrderLink()).toBeNull()
    expect(revalidate).toHaveBeenCalledWith(...BUST)
  })

  it('мусор в БД читается как «не задано»', async () => {
    await put('order_link', { kind: 'url', url: 'javascript:alert(1)' })
    await put('favicon', { id: '../../etc' })
    expect(await getOrderLink()).toBeNull()
    expect(await getFaviconId()).toBeNull()
  })

  it('без прав владельца ничего не меняет', async () => {
    guard.fail = 403
    await expect(actions.saveOrderLink({ kind: 'telegram', value: 'new_name' })).rejects.toThrow('forbidden')
    await expect(actions.resetOrderLink()).rejects.toThrow('forbidden')
    await expect(upload(PNG)).rejects.toThrow('forbidden')
    await expect(actions.resetFavicon()).rejects.toThrow('forbidden')
    expect(await setting('order_link')).toBeUndefined()
    expect(await files()).toEqual([])
  })
})

describe('favicon', () => {
  const get = (file: string) => media.GET(new Request(`http://localhost/media/site/${file}`), { params: Promise.resolve({ file }) })

  it('кладёт квадратные PNG 64 и 180 без метаданных и отдаёт их публичным маршрутом', async () => {
    const res = await upload(PNG)
    if (!res.ok) throw new Error(res.error)
    expect(await getFaviconId()).toBe(res.id)
    expect((await files()).sort()).toEqual([`public/site/${res.id}-180.png`, `public/site/${res.id}-64.png`])
    for (const size of [64, 180]) {
      const r = await get(`${res.id}-${size}.png`)
      expect(r.status).toBe(200)
      expect(r.headers.get('content-type')).toBe('image/png')
      expect(r.headers.get('x-content-type-options')).toBe('nosniff')
      const bytes = Buffer.from(await r.arrayBuffer())
      const meta = await sharp(bytes).metadata()
      expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(['png', size, size, undefined])
    }
    expect(revalidate).toHaveBeenCalledWith(...BUST)
  })

  it('новая загрузка получает новый uuid и убирает старые файлы', async () => {
    const a = await upload(PNG)
    const b = await upload(PNG)
    if (!a.ok || !b.ok) throw new Error('загрузка не прошла')
    expect(b.id).not.toBe(a.id)
    expect((await files()).every((k) => k.includes(b.id))).toBe(true)
  })

  it('отклоняет SVG, подделку под PNG и файл больше 1 МБ, старая иконка остаётся', async () => {
    const a = await upload(PNG)
    if (!a.ok) throw new Error(a.error)
    const bad = [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.concat([PNG.subarray(0, 8), Buffer.from('<html></html>')]),
      Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]),
    ]
    for (const bytes of bad) expect(await upload(bytes)).toMatchObject({ ok: false })
    expect(await actions.uploadFavicon(new FormData())).toMatchObject({ ok: false })
    expect(await getFaviconId()).toBe(a.id)
    expect(await files()).toHaveLength(2)
  })

  it('«вернуть стандартную» удаляет запись и файлы', async () => {
    await upload(PNG)
    await actions.resetFavicon()
    expect(await getFaviconId()).toBeNull()
    expect(await files()).toEqual([])
  })

  it('маршрут не читает чужие ключи', async () => {
    await getStorage().put('public/works/w/a.png', PNG, 'image/png')
    for (const f of ['..', '../works/w/a.png', 'a.png', '0d6a5b8e-0000-4000-8000-000000000000-64.png']) expect((await get(f)).status, f).toBe(404)
  })
})

describe('состояние сервера', () => {
  const byId = async (timeoutMs?: number) => Object.fromEntries((await getServerState(timeoutMs)).map((c) => [c.id, c]))

  it('на своём сервере: база, хранилище, бот, почта, сборка, процессор, память, диск', async () => {
    vi.stubEnv('VERCEL', '')
    const s = await byId()
    expect(Object.keys(s)).toEqual(['db', 'storage', 'bot', 'mail', 'build', 'cpu', 'memory', 'disk'])
    expect(s.db.state).toBe('ok')
    expect(s.db.detail).toMatch(/мс/)
    expect(s.db.detail).toMatch(/МБ/)
    expect(s.storage).toMatchObject({ state: 'ok', detail: expect.stringContaining('fs') })
    expect(s.bot.state).toBe('off')
    expect(s.build.detail).toContain(`Node ${process.version}`)
    for (const id of ['cpu', 'memory', 'disk']) {
      expect(s[id].percent).toBeGreaterThanOrEqual(0)
      expect(s[id].percent).toBeLessThanOrEqual(100)
    }
    // Проверка хранилища ничего не пишет.
    expect(await files()).toEqual([])
  })

  it('на Vercel: без процессора, памяти и диска; короткий commit и регион', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abcdef1234567890')
    vi.stubEnv('VERCEL_REGION', 'fra1')
    const s = await byId()
    expect(Object.keys(s)).toEqual(['db', 'storage', 'bot', 'mail', 'build'])
    expect(s.build.detail).toContain('abcdef1')
    expect(s.build.detail).not.toContain('abcdef12')
    expect(s.build.detail).toContain('fra1')
  })

  it('сбой или зависание одной проверки не роняет остальные и не показывает текст исключения', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(getStorage(), 'ping').mockRejectedValueOnce(new Error('connect ECONNREFUSED 10.0.0.1:9000 key=SECRET'))
    let s = await byId()
    expect(s.storage.state).toBe('bad')
    expect(JSON.stringify(s)).not.toMatch(/10\.0\.0\.1|SECRET/)
    expect(s.db.state).toBe('ok')

    vi.spyOn(getStorage(), 'ping').mockImplementationOnce(() => new Promise(() => {}))
    s = await byId(200)
    expect(s.storage).toMatchObject({ state: 'bad', detail: expect.stringContaining('не ответил') })
    expect(s.db.state).toBe('ok')
  })
})
