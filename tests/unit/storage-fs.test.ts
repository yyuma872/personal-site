import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createFsStorage } from '@/server/storage/fs'
import { assertStorageKey } from '@/server/storage/types'

let root: string
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'storage-fs-'))
})
afterEach(() => rm(root, { recursive: true, force: true }))

const BODY = Buffer.from([0, 1, 2, 250, 251, 252])

describe('fs-хранилище', () => {
  it('ping: проходит и для ещё не созданного каталога, ничего не создаёт; файл вместо каталога даёт ошибку', async () => {
    await createFsStorage(path.join(root, 'none', 'yet')).ping()
    expect(await readdir(root)).toEqual([])
    await createFsStorage(root).put('file', BODY, 'x/y')
    await expect(createFsStorage(path.join(root, 'file')).ping()).rejects.toThrow()
  })

  it('list возвращает ключи под префиксом, для отсутствующего префикса пусто', async () => {
    const s = createFsStorage(root)
    await s.put('public/works/w1/a.webp', BODY, 'image/webp')
    await s.put('public/works/w1/b.webp', BODY, 'image/webp')
    await s.put('public/works/w2/c.webp', BODY, 'image/webp')
    expect((await s.list('public/works/w1/')).sort()).toEqual(['public/works/w1/a.webp', 'public/works/w1/b.webp'])
    expect(await s.list('public/works/none/')).toEqual([])
    await expect(s.list('../')).rejects.toThrow()
  })

  it('put, затем get возвращает те же байты', async () => {
    const s = createFsStorage(root)
    await s.put('documents/a1b2/file', BODY, 'application/octet-stream')
    expect((await s.get('documents/a1b2/file')).equals(BODY)).toBe(true)
  })

  it('кладёт файл внутрь корня по ключу', async () => {
    await createFsStorage(root).put('documents/x', BODY, 'application/octet-stream')
    expect((await stat(path.join(root, 'documents/x'))).size).toBe(BODY.length)
  })

  it('файл доступен только владельцу процесса (0600)', async () => {
    await createFsStorage(root).put('documents/x', BODY, 'application/octet-stream')
    expect((await stat(path.join(root, 'documents/x'))).mode & 0o777).toBe(0o600)
  })

  it('put перезаписывает и не оставляет временных файлов', async () => {
    const s = createFsStorage(root)
    await s.put('documents/x', Buffer.from('old'), 'text/plain')
    await s.put('documents/x', BODY, 'application/octet-stream')
    expect((await s.get('documents/x')).equals(BODY)).toBe(true)
    expect(await readdir(path.join(root, 'documents'))).toEqual(['x'])
  })

  it('delete удаляет файл, get после этого падает', async () => {
    const s = createFsStorage(root)
    await s.put('documents/x', BODY, 'application/octet-stream')
    await s.delete('documents/x')
    await expect(s.get('documents/x')).rejects.toThrow()
  })

  it('delete отсутствующего ключа не падает', async () => {
    await expect(createFsStorage(root).delete('documents/none')).resolves.toBeUndefined()
  })

  it.each(['../evil', 'documents/../../evil', 'a/../b'])('ключ с .. отклоняется до обращения к диску: %s', async (key) => {
    const s = createFsStorage(root)
    await expect(s.put(key, BODY, 'text/plain')).rejects.toThrow(/ключ/)
    await expect(s.get(key)).rejects.toThrow(/ключ/)
    await expect(s.delete(key)).rejects.toThrow(/ключ/)
    expect(await readdir(root)).toEqual([])
  })
})

describe('assertStorageKey', () => {
  it.each(['documents/0f9e-uuid', 'a', 'a/b/c.bin', 'x_y-z.1'])('принимает %s', (key) => {
    expect(() => assertStorageKey(key)).not.toThrow()
  })

  it.each([
    ['пустой', ''],
    ['абсолютный', '/etc/passwd'],
    ['с ..', 'a/../b'],
    ['.. целиком', '..'],
    ['сегмент .', 'a/./b'],
    ['пустой сегмент', 'a//b'],
    ['слэш в конце', 'a/'],
    ['заглавные', 'Documents/a'],
    ['обратный слэш', 'a\\b'],
    ['пробел', 'a b'],
    ['нулевой байт', 'a\0b'],
    ['кириллица', 'документ'],
    ['слишком длинный', 'a'.repeat(513)],
  ])('отклоняет: %s', (_, key) => {
    expect(() => assertStorageKey(key)).toThrow(/ключ/)
  })
})

const chunks = async function* (...parts: number[][]) {
  for (const p of parts) yield Uint8Array.from(p)
}
const text = async (s: ReadableStream) => Buffer.from(await new Response(s).arrayBuffer())

describe('fs-хранилище: большие файлы', () => {
  it('подписывать нечем: presignPut и presignGet дают null', async () => {
    const s = createFsStorage(root)
    expect(await s.presignPut('a', { contentType: 'audio/mpeg', size: 1, expires: 60 })).toBeNull()
    expect(await s.presignGet('a', { expires: 60 })).toBeNull()
  })

  it('head и getRange', async () => {
    const s = createFsStorage(root)
    expect(await s.head('a/none')).toBeNull()
    await s.put('a/x', BODY, 'x/y')
    expect(await s.head('a/x')).toEqual({ size: 6 })
    expect([...(await s.getRange('a/x', 1, 3))]).toEqual([1, 2, 250])
    expect([...(await s.getRange('a/x', 4, 100))]).toEqual([251, 252])
  })

  it('stream отдаёт кусок файла, большой файл приходит частями, отмена не ломает', async () => {
    const s = createFsStorage(root)
    const big = Buffer.alloc(200_000, 7)
    await s.put('a/big', big, 'x/y')
    expect((await text(await s.stream('a/big', 10, 150_009))).length).toBe(150_000)
    const reader = (await s.stream('a/big', 0, big.length - 1)).getReader()
    expect((await reader.read()).value!.length).toBeLessThanOrEqual(64 * 1024)
    await reader.cancel()
    await expect(s.stream('a/none', 0, 1)).rejects.toThrow()
  })

  it('write пишет поток только точного размера и не оставляет временных файлов', async () => {
    const s = createFsStorage(root)
    expect(await s.write('a/x', chunks([1, 2], [3]), 3)).toBe('ok')
    expect([...(await s.get('a/x'))]).toEqual([1, 2, 3])
    expect(await s.write('a/y', chunks([1, 2], [3]), 2)).toBe('size')
    expect(await s.write('a/y', chunks([1]), 2)).toBe('size')
    expect(await s.write('a/y', null, 2)).toBe('size')
    expect(await s.write('a/x', chunks([9, 9, 9]), 3, async () => false)).toBe('rejected')
    expect([...(await s.get('a/x'))]).toEqual([1, 2, 3])
    expect((await stat(path.join(root, 'a/x'))).mode & 0o777).toBe(0o600)
    expect(await readdir(path.join(root, 'a'))).toEqual(['x'])
  })

  it('новые методы тоже проверяют ключ', async () => {
    const s = createFsStorage(root)
    await expect(s.head('../a')).rejects.toThrow(/ключ/)
    await expect(s.getRange('../a', 0, 1)).rejects.toThrow(/ключ/)
    await expect(s.stream('../a', 0, 1)).rejects.toThrow(/ключ/)
    await expect(s.write('../a', chunks([1]), 1)).rejects.toThrow(/ключ/)
    expect(await readdir(root)).toEqual([])
  })
})
