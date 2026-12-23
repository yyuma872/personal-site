import 'server-only'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, mkdir, open, readdir, readFile, rename, rm, stat, type FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { assertStorageKey, assertStoragePrefix, type FsStorage } from './types'

const CHUNK = 64 * 1024

export function createFsStorage(rootDir: string): FsStorage {
  const root = path.resolve(rootDir)

  function resolve(key: string): string {
    assertStorageKey(key)
    const full = path.resolve(root, key)
    if (!full.startsWith(root + path.sep)) throw new Error('недопустимый ключ хранилища')
    return full
  }

  // Атомарно: пишем во временный файл рядом и переименовываем. Читатель видит старую или новую версию целиком.
  async function atomic<T extends string>(full: string, fill: (fh: FileHandle) => Promise<T>): Promise<T> {
    await mkdir(path.dirname(full), { recursive: true, mode: 0o700 })
    const tmp = `${full}.${randomUUID()}.tmp`
    const fh = await open(tmp, 'wx', 0o600)
    try {
      let result: T
      try {
        result = await fill(fh)
        if (result === 'ok') await fh.sync()
      } finally {
        await fh.close()
      }
      if (result === 'ok') await rename(tmp, full)
      return result
    } finally {
      // После rename временного файла уже нет; при любой неудаче он убирается здесь.
      await rm(tmp, { force: true })
    }
  }

  return {
    driver: 'fs',
    // contentType хранится в БД (documents.mime), на диск не пишется.
    async put(key, body) {
      await atomic(resolve(key), async (fh) => {
        await fh.writeFile(body)
        return 'ok'
      })
    },
    async write(key, body, size, commit) {
      return atomic(resolve(key), async (fh) => {
        let total = 0
        for await (const chunk of body ?? []) {
          total += chunk.byteLength
          if (total > size) return 'size'
          await fh.writeFile(chunk)
        }
        if (total !== size) return 'size'
        return commit && !(await commit()) ? 'rejected' : 'ok'
      })
    },
    async head(key) {
      try {
        return { size: (await stat(resolve(key))).size }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw e
      }
    },
    async getRange(key, start, end) {
      const fh = await open(resolve(key), 'r')
      try {
        const length = Math.max(0, Math.min(end + 1, (await fh.stat()).size) - start)
        const { bytesRead, buffer } = await fh.read(Buffer.alloc(length), 0, length, start)
        return buffer.subarray(0, bytesRead)
      } finally {
        await fh.close()
      }
    },
    async stream(key, start, end) {
      // Открываем до ответа: отсутствующий файл это ошибка здесь, а не оборванный поток.
      const fh = await open(resolve(key), 'r')
      let position = start
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          const length = Math.min(CHUNK, end - position + 1)
          try {
            const { bytesRead, buffer } = await fh.read(new Uint8Array(length), 0, length, position)
            position += bytesRead
            if (bytesRead) controller.enqueue(buffer.subarray(0, bytesRead))
            if (bytesRead && position <= end) return
            controller.close()
          } catch (e) {
            await fh.close()
            throw e
          }
          await fh.close()
        },
        async cancel() {
          await fh.close()
        },
      })
    },
    async presignPut() {
      return null
    },
    async presignGet() {
      return null
    },
    async get(key) {
      return readFile(resolve(key))
    },
    async delete(key) {
      await rm(resolve(key), { force: true })
    },
    // Каталога может ещё не быть (его создаёт первая запись): тогда проверяется ближайший существующий.
    async ping() {
      for (let dir = root; ; dir = path.dirname(dir)) {
        try {
          if (!(await stat(dir)).isDirectory()) throw new Error('не каталог')
          return await access(dir, constants.R_OK | constants.W_OK)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        }
      }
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
