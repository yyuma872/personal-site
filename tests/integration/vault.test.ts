import { randomBytes, randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb, getPool } from '@/server/db/client'
import { botStatus, notifications, pages, pageTags, tags, vault, vaultHistory, vaultItems } from '@/server/db/schema'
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
const v = await import('@/server/vault')
const inbox = await import('@/server/bot/inbox')
const images = await import('@/app/api/kb/images/route')
const markdown = await import('@/app/api/kb/[id]/markdown/route')
const { getStorage } = await import('@/server/storage')

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
const clean = async () => {
  await db.delete(pages)
  await db.delete(tags)
  await db.delete(vault)
  await db.delete(vaultHistory)
  await db.delete(notifications)
  await db.delete(botStatus)
}
beforeEach(async () => {
  guard.fail = null
  await clean()
})
afterAll(async () => {
  await clean()
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})

const b64 = (n: number) => randomBytes(n).toString('base64')
const wrap = () => ({ iterations: 600_000, salt: b64(16), iv: b64(12), key: b64(48) })
const wraps = () => ({ password: wrap(), recovery: wrap() })
const sealed = (blocks = 1) => ({ iv: b64(12), ciphertext: b64(blocks * 1024 + 16) })
const NIL = '00000000-0000-4000-8000-000000000000'

const secret = async (parentId: string | null = null) => {
  await v.createVault(wraps())
  const id = randomUUID()
  await v.createSecret({ id, parentId, ...sealed() })
  return id
}

describe('сейф', () => {
  it('пока не создан: null; создаётся один раз и не перезаписывается', async () => {
    expect(await v.getVault()).toBeNull()
    const first = wraps()
    expect(await v.createVault(first)).toEqual({ version: 1 })
    expect(await v.createVault(wraps())).toEqual({ exists: true })
    expect(await v.getVault()).toEqual({ version: 1, ...first })
  })

  it('из параллельных созданий выигрывает одно', async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => v.createVault(wraps())))
    expect(all.filter((r) => 'version' in r)).toHaveLength(1)
    expect(await db.select().from(vault)).toHaveLength(1)
  })

  it('повтор того же запроса (ответ потерялся) считается успехом', async () => {
    const w = wraps()
    await v.createVault(w)
    expect(await v.createVault(w)).toEqual({ version: 1 })
    const next = wraps()
    expect(await v.replaceVault({ version: 1, ...next })).toEqual({ version: 2 })
    expect(await v.replaceVault({ version: 1, ...next })).toEqual({ version: 2 })
  })

  it('замена обёрток только с текущей версией', async () => {
    await v.createVault(wraps())
    const next = wraps()
    expect(await v.replaceVault({ version: 1, ...next })).toEqual({ version: 2 })
    expect(await v.replaceVault({ version: 1, ...wraps() })).toEqual({ conflict: true })
    expect(await v.getVault()).toEqual({ version: 2, ...next })
  })

  it('прежние обёртки сохраняются в истории, владелец получает уведомление, повтор ничего не добавляет', async () => {
    const [first, next] = [wraps(), wraps()]
    await v.createVault(first)
    await v.replaceVault({ version: 1, ...next })
    await v.replaceVault({ version: 1, ...next })
    await v.replaceVault({ version: 1, ...wraps() })
    expect(await db.select().from(vaultHistory)).toMatchObject([{ version: 1, ...first }])
    expect((await db.select().from(notifications)).filter((n) => n.kind === 'vault')).toHaveLength(1)
  })

  it('замена без сейфа не создаёт его', async () => {
    expect(await v.replaceVault({ version: 1, ...wraps() })).toEqual({ conflict: true })
    expect(await v.getVault()).toBeNull()
  })

  it('слабые и битые параметры отклоняются, лишние поля не сохраняются', async () => {
    const bad = (patch: object) => v.createVault({ ...wraps(), password: { ...wrap(), ...patch } })
    for (const patch of [{ iterations: 1000 }, { iterations: 599_999 }, { iterations: 10_000_001 }, { salt: b64(8) }, { iv: b64(16) }, { key: b64(32) }, { key: 'мой пароль' }]) await expect(bad(patch)).rejects.toThrow()
    expect(await v.getVault()).toBeNull()
    await v.createVault({ ...wraps(), masterPassword: 'CANARY', password: { ...wrap(), plain: 'CANARY' } })
    expect(JSON.stringify(await db.select().from(vault))).not.toContain('CANARY')
  })

  it('вторую строку не вставить и в обход action', async () => {
    await v.createVault(wraps())
    await expect(db.insert(vault).values({ id: 2, ...wraps() })).rejects.toMatchObject({ cause: { constraint: 'vault_single_check' } })
  })
})

describe('записи сейфа', () => {
  it('createSecret: страница с безликим названием и шифротекст, узел для дерева', async () => {
    await v.createVault(wraps())
    const folder = await kb.createPage({ parentId: null, kind: 'folder' })
    const id = randomUUID()
    const s = sealed()
    const node = await v.createSecret({ id, parentId: folder.id, ...s })
    expect(node).toMatchObject({ id, parentId: folder.id, kind: 'secret', title: SECRET_TITLE, icon: null, position: 0, tagIds: [] })
    expect(await kb.getPage(id)).toMatchObject({ kind: 'secret', title: SECRET_TITLE, content: [], plain: '', icon: null, cover: null })
    expect(await v.getSecret(id)).toEqual({ id, version: 1, ...s })
    expect(await v.listSecrets()).toEqual([{ id, version: 1, ...s }])
  })

  it('без сейфа, с занятым id, с чужим или защищённым родителем не создаётся', async () => {
    await expect(v.createSecret({ id: randomUUID(), parentId: null, ...sealed() })).rejects.toThrow()
    const id = await secret()
    const before = await v.getSecret(id)
    const page = await kb.createPage({ parentId: null })
    await expect(v.createSecret({ id, parentId: null, ...sealed() })).rejects.toThrow()
    await expect(v.createSecret({ id: page.id, parentId: null, ...sealed() })).rejects.toThrow()
    await expect(v.createSecret({ id: randomUUID(), parentId: NIL, ...sealed() })).rejects.toThrow()
    await expect(v.createSecret({ id: randomUUID(), parentId: id, ...sealed() })).rejects.toThrow()
    expect(await v.getSecret(id)).toEqual(before)
    expect(await db.select().from(pages)).toHaveLength(2)
  })

  it('saveSecret: версия растёт, старая версия даёт конфликт, повтор того же сохранения успешен, дата страницы меняется', async () => {
    const id = await secret()
    const before = (await kb.getPage(id))!.updatedAt
    const s = sealed(2)
    const r = await v.saveSecret({ id, version: 1, ...s })
    expect(r).toMatchObject({ version: 2, updatedAt: expect.any(Date) })
    expect((await kb.getPage(id))!.updatedAt.getTime()).toBeGreaterThan(before.getTime())
    expect(await v.saveSecret({ id, version: 1, ...sealed() })).toEqual({ conflict: true })
    expect(await v.saveSecret({ id, version: 1, ...s })).toMatchObject({ version: 2 })
    expect(await v.getSecret(id)).toEqual({ id, version: 2, ...s })
    expect(await v.saveSecret({ id: NIL, version: 1, ...sealed() })).toEqual({ conflict: true })
  })

  it('не шифротекст (не base64, не кратно блоку, слишком большой) отклоняется', async () => {
    const id = await secret()
    const plain = Buffer.from(JSON.stringify({ title: 'CANARY' })).toString('base64')
    for (const ciphertext of ['CANARY', plain, b64(1024), b64(16), b64(129 * 1024 + 16), '']) await expect(v.saveSecret({ id, version: 1, iv: b64(12), ciphertext })).rejects.toThrow()
    await expect(v.saveSecret({ id, version: 1, ...sealed(), iv: b64(16) })).rejects.toThrow()
    expect((await v.getSecret(id))!.version).toBe(1)
  })

  it('удаление страницы и папки уносит шифротекст', async () => {
    const folder = await kb.createPage({ parentId: null, kind: 'folder' })
    await secret(folder.id)
    await kb.deletePage(folder.id)
    expect(await db.select().from(vaultItems)).toHaveLength(0)
  })

  it('обычную страницу getSecret не отдаёт', async () => {
    const p = await kb.createPage({ parentId: null })
    expect(await v.getSecret(p.id)).toBeNull()
  })
})

describe('обычные пути не пишут в защищённую запись и не отдают её', () => {
  const page = async (id: string) => (await db.select().from(pages).where(eq(pages.id, id)))[0]

  it('savePage отклоняется', async () => {
    const id = await secret()
    const before = await page(id)
    await expect(kb.savePage({ id, version: 1, title: 'CANARY', icon: null, cover: null, content: [{ text: 'CANARY' }] })).rejects.toThrow()
    expect(await page(id)).toEqual(before)
  })

  it('база сама не принимает открытый текст в secret', async () => {
    const id = await secret()
    for (const patch of [{ title: 'CANARY' }, { icon: '🔑' }, { cover: 'CANARY' }, { plain: 'CANARY' }, { content: ['CANARY'] }])
      await expect(db.update(pages).set(patch).where(eq(pages.id, id))).rejects.toMatchObject({ cause: { constraint: 'pages_secret_empty_check' } })
  })

  it('теги не ставятся', async () => {
    const id = await secret()
    const tag = await kb.createTag({ name: 'банк' })
    await expect(kb.setPageTag({ pageId: id, tagId: tag.id, on: true })).rejects.toThrow()
    expect(await db.select().from(pageTags)).toHaveLength(0)
  })

  it('внутри записи ничего не создать и не перенести, саму запись перенести можно', async () => {
    const id = await secret()
    const p = await kb.createPage({ parentId: null })
    const f = await kb.createPage({ parentId: null, kind: 'folder' })
    await expect(kb.createPage({ parentId: id, title: 'CANARY' })).rejects.toThrow()
    await expect(kb.movePage({ id: p.id, parentId: id, position: 0 })).rejects.toThrow()
    await kb.movePage({ id, parentId: f.id, position: 0 })
    expect(await page(id)).toMatchObject({ parentId: f.id, title: SECRET_TITLE })
  })

  it('поиск и последние страницы запись пропускают', async () => {
    await secret()
    expect(await kb.searchPages('Защищённая')).toEqual([])
    expect(await kb.recentPages(10)).toEqual([])
  })

  it('экспорт и загрузка картинки отклоняются, файл не сохраняется', async () => {
    const id = await secret()
    const md = await markdown.GET(new Request('http://localhost:3000/x'), { params: Promise.resolve({ id }) })
    expect(md.status).toBe(403)
    expect(await md.text()).toBe('')
    const { default: sharp } = await import('sharp')
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer()
    const form = new FormData()
    form.set('pageId', id)
    form.set('file', new File([new Uint8Array(png)], 'a.png', { type: 'image/png' }))
    const res = await images.POST(new Request('http://localhost:3000/api/kb/images', { method: 'POST', body: form, headers: { 'sec-fetch-site': 'same-origin' } }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'secret_page' })
    expect(await getStorage().list(`private/kb/${id}/`)).toEqual([])
  })

  it('бот не пишет в запись, даже если она записана как «Входящие»', async () => {
    const id = await secret()
    await db.insert(botStatus).values({ key: 'inbox_page_id', value: id })
    await inbox.addInboxNote('CANARY')
    expect(await inbox.getInboxPageId()).not.toBe(id)
    expect(await page(id)).toMatchObject({ content: [], plain: '' })
  })
})

it('каждый action требует владельца', async () => {
  guard.fail = 403
  const calls = [() => v.getVault(), () => v.createVault(wraps()), () => v.replaceVault({ version: 1, ...wraps() }), () => v.listSecrets(), () => v.getSecret(NIL), () => v.createSecret({ id: NIL, parentId: null, ...sealed() }), () => v.saveSecret({ id: NIL, version: 1, ...sealed() })]
  expect(calls).toHaveLength(Object.keys(v).length)
  for (const c of calls) await expect(c()).rejects.toBeInstanceOf(OwnerError)
})
