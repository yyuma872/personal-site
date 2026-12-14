import 'server-only'
import { randomUUID } from 'node:crypto'
import { mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { assertStorageKey, assertStoragePrefix, type Storage } from './types'

export function createFsStorage(rootDir: string): Storage {
  const root = path.resolve(rootDir)

  function resolve(key: string): string {
    assertStorageKey(key)
    const full = path.resolve(root, key)
    if (!full.startsWith(root + path.sep)) throw new Error('недопустимый ключ хранилища')
    return full
  }

  return {
    driver: 'fs',
    // contentType хранится в БД (documents.mime), на диск не пишется.
    async put(key, body) {
      const full = resolve(key)
      await mkdir(path.dirname(full), { recursive: true, mode: 0o700 })
      // Атомарно: пишем во временный файл рядом и переименовываем. Читатель видит старую или новую версию целиком.
      const tmp = `${full}.${randomUUID()}.tmp`
      const fh = await open(tmp, 'wx', 0o600)
      try {
        await fh.writeFile(body)
        await fh.sync()
      } catch (e) {
        await fh.close()
        await rm(tmp, { force: true })
        throw e
      }
      await fh.close()
      try {
        await rename(tmp, full)
      } catch (e) {
        await rm(tmp, { force: true })
        throw e
      }
    },
    async get(key) {
      return readFile(resolve(key))
    },
    async delete(key) {
      await rm(resolve(key), { force: true })
    },
    async list(prefix) {
      assertStoragePrefix(prefix)
      const dir = resolve(prefix.slice(0, -1))
      const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
        if (e.code === 'ENOENT') return []
        throw e
      })
      // Недописанные .tmp от put не ключи.
      return entries
        .filter((d) => d.isFile() && !d.name.endsWith('.tmp'))
        .map((d) => path.relative(root, path.join(d.parentPath, d.name)).split(path.sep).join('/'))
    },
  }
}
