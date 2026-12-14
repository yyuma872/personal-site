import { readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb, getPool } from '@/server/db/client'
import { documents } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'

// Охрана подменена (как в dashboard.test.ts): requireOwner покрыта в guard.test.ts, настоящий 401 проверяет e2e.
const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))

const { listDocuments, renameDocument, deleteDocument, setShowOnSite } = await import('@/server/documents')
const { readDocument } = await import('@/server/docs/store')
const uploadRoute = await import('@/app/api/documents/route')
const fileRoute = await import('@/app/api/documents/[id]/route')
const publicRoute = await import('@/app/files/[file]/route')

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
afterAll(async () => {
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})

beforeEach(async () => {
  guard.fail = null
  await db.delete(documents)
  await rm(ROOT, { recursive: true, force: true })
})

const MARKER = 'SECRET-CONTRACT-BODY-7f3a'
const pdf = (text = MARKER) => Buffer.from(`%PDF-1.7\n${text}\n%%EOF\n`)
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])

function uploadRequest(file: { name: string; type: string; bytes: Buffer }, category = 'contract') {
  const form = new FormData()
  form.set('category', category)
  form.set('file', new File([new Uint8Array(file.bytes)], file.name, { type: file.type }))
  return new Request('http://localhost:3000/api/documents', {
    method: 'POST',
    body: form,
    headers: { origin: 'http://localhost:3000', host: 'localhost:3000' },
  })
}

async function upload(name: string, bytes = pdf(), category = 'contract') {
  const res = await uploadRoute.POST(uploadRequest({ name, type: 'application/pdf', bytes }, category))
  expect(res.status).toBe(201)
  return ((await res.json()) as { doc: { id: string } }).doc.id
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const getFile = (id: string, qs = '') => fileRoute.GET(new Request(`http://localhost:3000/api/documents/${id}${qs}`), ctx(id))
const getPublic = (file: string) => publicRoute.GET(new Request(`http://localhost:3000/files/${file}`), { params: Promise.resolve({ file }) })

async function storedFiles(): Promise<Buffer[]> {
  const names = await readdir(ROOT, { recursive: true, withFileTypes: true }).catch(() => [])
  return Promise.all(names.filter((d) => d.isFile()).map((d) => readFile(path.join(d.parentPath, d.name))))
}

describe('загрузка', () => {
  it('в хранилище и в БД нет ни исходных байтов, ни названия', async () => {
    const name = 'Договор аренды офиса.pdf'
    const id = await upload(name)
    const files = await storedFiles()
    expect(files).toHaveLength(1)
    for (const needle of [Buffer.from(MARKER), Buffer.from('%PDF'), Buffer.from(name), Buffer.from('Договор')]) {
      expect(files[0].includes(needle)).toBe(false)
    }
    const [row] = await db.select().from(documents).where(eq(documents.id, id))
    expect(row.nameEnc.includes(Buffer.from('Договор'))).toBe(false)
    expect(row).toMatchObject({ mime: 'application/pdf', size: pdf().length, category: 'contract', storageKey: `documents/${id}` })
  })

  it('.pdf с содержимым PNG — 415, в хранилище и БД пусто', async () => {
    const res = await uploadRoute.POST(uploadRequest({ name: 'x.pdf', type: 'application/pdf', bytes: PNG }))
    expect(res.status).toBe(415)
    expect(await storedFiles()).toHaveLength(0)
    expect(await db.select().from(documents)).toHaveLength(0)
  })

  it('больше 4 МБ — 413', async () => {
    const big = Buffer.concat([pdf(), Buffer.alloc(4 * 1024 * 1024)])
    const res = await uploadRoute.POST(uploadRequest({ name: 'big.pdf', type: 'application/pdf', bytes: big }))
    expect(res.status).toBe(413)
    expect(await db.select().from(documents)).toHaveLength(0)
  })

  it('неизвестный раздел — 400; чужой Origin — 403; без владельца — 401', async () => {
    expect((await uploadRoute.POST(uploadRequest({ name: 'a.pdf', type: 'application/pdf', bytes: pdf() }, 'evil'))).status).toBe(400)
    const foreign = uploadRequest({ name: 'a.pdf', type: 'application/pdf', bytes: pdf() })
    foreign.headers.set('origin', 'https://evil.example')
    expect((await uploadRoute.POST(foreign)).status).toBe(403)
    guard.fail = 401
    expect((await uploadRoute.POST(uploadRequest({ name: 'a.pdf', type: 'application/pdf', bytes: pdf() }))).status).toBe(401)
    expect(await db.select().from(documents)).toHaveLength(0)
  })
})

describe('список, поиск, переименование, удаление', () => {
  it('список с расшифрованными названиями, поиск на сервере без учёта регистра', async () => {
    await upload('Договор аренды.pdf')
    await upload('Сертификат React.pdf', pdf(), 'certificate')
    expect((await listDocuments()).map((d) => d.name).sort()).toEqual(['Договор аренды.pdf', 'Сертификат React.pdf'])
    expect((await listDocuments({ q: 'react' })).map((d) => d.name)).toEqual(['Сертификат React.pdf'])
  })

  it('переименование шифрует новое название', async () => {
    const id = await upload('old.pdf')
    await renameDocument({ id, name: '  Новое/имя.pdf ' })
    expect((await listDocuments())[0].name).toBe('Новоеимя.pdf')
    const [row] = await db.select().from(documents).where(eq(documents.id, id))
    expect(row.nameEnc.includes(Buffer.from('Новое'))).toBe(false)
    await expect(renameDocument({ id, name: ' / ' })).rejects.toThrow()
  })

  it('удаление убирает объект из хранилища и запись', async () => {
    const id = await upload('a.pdf')
    await deleteDocument({ id })
    expect(await storedFiles()).toHaveLength(0)
    expect(await listDocuments()).toEqual([])
  })

  it('если объекта в хранилище уже нет, запись всё равно удаляется', async () => {
    const id = await upload('a.pdf')
    await rm(ROOT, { recursive: true, force: true })
    await deleteDocument({ id })
    expect(await listDocuments()).toEqual([])
  })

  it('без владельца actions отказывают, неверный id не проходит zod', async () => {
    const id = await upload('a.pdf')
    await expect(renameDocument({ id: 'nope', name: 'x' })).rejects.toThrow()
    guard.fail = 403
    await expect(listDocuments()).rejects.toBeInstanceOf(OwnerError)
    await expect(deleteDocument({ id })).rejects.toBeInstanceOf(OwnerError)
    guard.fail = null
    expect(await listDocuments()).toHaveLength(1)
  })
})

describe('GET /api/documents/:id', () => {
  it('отдаёт расшифрованный файл с настоящим MIME и защитными заголовками', async () => {
    const id = await upload('Договор "А".pdf')
    const res = await getFile(id)
    expect(res.status).toBe(200)
    expect(Buffer.from(await res.arrayBuffer()).equals(pdf())).toBe(true)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('content-disposition')).toMatch(/^inline; .*filename\*=UTF-8''%D0%94/)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('content-security-policy')).toBe('sandbox')
    expect((await getFile(id, '?download=1')).headers.get('content-disposition')).toMatch(/^attachment; /)
  })

  it('без входа 401, не uuid и несуществующий — 404', async () => {
    const id = await upload('a.pdf')
    expect((await getFile('../../etc/passwd')).status).toBe(404)
    expect((await getFile('6f1c1f0e-3b8a-4c62-9f0e-6a2b1b7c9d10')).status).toBe(404)
    guard.fail = 401
    expect((await getFile(id)).status).toBe(401)
  })

  it('подмена storage_key даёт ошибку расшифровки, а не чужой файл', async () => {
    const a = await upload('a.pdf', pdf('AAAA'))
    const b = await upload('b.pdf', pdf('BBBB'))
    // storage_key уникален: сначала освобождаем ключ B (файл B остаётся на месте), потом направляем A на файл B.
    await db.update(documents).set({ storageKey: 'documents/moved' }).where(eq(documents.id, b))
    await db.update(documents).set({ storageKey: `documents/${b}` }).where(eq(documents.id, a))
    await expect(readDocument(a)).rejects.toThrow()
    expect((await getFile(a)).status).toBe(500)
  })
})

describe('резюме на сайте', () => {
  it('отметка ru открывает /files/resume-ru.pdf без входа, снятие снова даёт 404', async () => {
    const id = await upload('Резюме.pdf', pdf('RESUME-RU'), 'resume')
    expect((await getPublic('resume-ru.pdf')).status).toBe(404)
    await setShowOnSite({ id, on: true, locale: 'ru' })
    guard.fail = 401 // публичная отдача не зависит от входа
    const res = await getPublic('resume-ru.pdf')
    expect(res.status).toBe(200)
    expect(Buffer.from(await res.arrayBuffer()).equals(pdf('RESUME-RU'))).toBe(true)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('cache-control')).toBe('public, max-age=300')
    guard.fail = null
    await setShowOnSite({ id, on: false, locale: 'ru' })
    expect((await getPublic('resume-ru.pdf')).status).toBe(404)
  })

  it('en без английской версии отдаёт ru; с английской — её', async () => {
    const ru = await upload('ru.pdf', pdf('RU'), 'resume')
    expect((await getPublic('resume-en.pdf')).status).toBe(404)
    await setShowOnSite({ id: ru, on: true, locale: 'ru' })
    expect(Buffer.from(await (await getPublic('resume-en.pdf')).arrayBuffer()).equals(pdf('RU'))).toBe(true)
    const en = await upload('en.pdf', pdf('EN'), 'resume')
    await setShowOnSite({ id: en, on: true, locale: 'en' })
    expect(Buffer.from(await (await getPublic('resume-en.pdf')).arrayBuffer()).equals(pdf('EN'))).toBe(true)
    expect(Buffer.from(await (await getPublic('resume-ru.pdf')).arrayBuffer()).equals(pdf('RU'))).toBe(true)
  })

  it('на локаль отмечен только один документ: новая отметка снимает старую', async () => {
    const a = await upload('a.pdf', pdf('A'), 'resume')
    const b = await upload('b.pdf', pdf('B'), 'resume')
    await setShowOnSite({ id: a, on: true, locale: 'ru' })
    await setShowOnSite({ id: b, on: true, locale: 'ru' })
    const marked = (await listDocuments()).filter((d) => d.showOnSite)
    expect(marked.map((d) => d.id)).toEqual([b])
    expect(Buffer.from(await (await getPublic('resume-ru.pdf')).arrayBuffer()).equals(pdf('B'))).toBe(true)
  })

  it('отметить можно только PDF из раздела «Резюме»; чужие имена файлов — 404', async () => {
    const contract = await upload('c.pdf', pdf(), 'contract')
    await expect(setShowOnSite({ id: contract, on: true, locale: 'ru' })).rejects.toThrow()
    const png = await uploadRoute.POST(uploadRequest({ name: 'r.png', type: 'image/png', bytes: PNG }, 'resume'))
    const pngId = ((await png.json()) as { doc: { id: string } }).doc.id
    await expect(setShowOnSite({ id: pngId, on: true, locale: 'ru' })).rejects.toThrow()
    expect((await getPublic('resume-de.pdf')).status).toBe(404)
    expect((await getPublic('passwd')).status).toBe(404)
  })
})
