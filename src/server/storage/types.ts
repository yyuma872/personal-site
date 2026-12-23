// Что нужно браузеру, чтобы отправить файл самому. Адрес временный: не логировать и не сохранять.
export type SignedRequest = { url: string; method: 'PUT'; headers: Record<string, string> }

export interface Storage {
  readonly driver: 'fs' | 's3'
  // expires в секундах. null: драйвер подписывать не умеет (fs), файл идёт через свои маршруты.
  presignPut(key: string, opts: { contentType: string; size: number; expires: number }): Promise<SignedRequest | null>
  presignGet(key: string, opts: { expires: number; contentType?: string; filename?: string }): Promise<string | null>
  // null: объекта нет.
  head(key: string): Promise<{ size: number } | null>
  // Байты с start по end включительно; end за концом файла обрезается.
  getRange(key: string, start: number, end: number): Promise<Buffer>
  put(key: string, body: Buffer, contentType: string): Promise<void>
  get(key: string): Promise<Buffer>
  // Идемпотентно: отсутствующий ключ не ошибка (так же ведёт себя S3 DeleteObject).
  delete(key: string): Promise<void>
  // Проверка доступа без записи (раздел «Состояние»).
  ping(): Promise<void>
  // Все ключи под префиксом (префикс заканчивается на «/»). Нет таких — пустой список.
  list(prefix: string): Promise<string[]>
}

// Только диск: потоковые запись и чтение, файл целиком в память не попадает.
export interface FsStorage extends Storage {
  readonly driver: 'fs'
  // 'size': пришло не ровно size байт. commit вызывается перед заменой файла; false отменяет запись.
  write(key: string, body: AsyncIterable<Uint8Array> | null, size: number, commit?: () => Promise<boolean>): Promise<'ok' | 'size' | 'rejected'>
  stream(key: string, start: number, end: number): Promise<ReadableStream<Uint8Array>>
}

export const isFsStorage = (s: Storage): s is FsStorage => s.driver === 'fs'

const SEGMENTS = /^[a-z0-9._-]+(\/[a-z0-9._-]+)*$/

// Ключи генерирует сервер, но проверяем всегда: это последняя защита от выхода за корень хранилища.
export function assertStorageKey(key: string): void {
  const ok =
    key.length <= 512 && SEGMENTS.test(key) && !key.includes('..') && !key.split('/').includes('.')
  if (!ok) throw new Error('недопустимый ключ хранилища')
}

// Префикс для list: ключ-каталог с завершающим «/».
export function assertStoragePrefix(prefix: string): void {
  if (!prefix.endsWith('/')) throw new Error('недопустимый префикс хранилища')
  assertStorageKey(prefix.slice(0, -1))
}
