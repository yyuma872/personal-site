export interface Storage {
  readonly driver: 'fs' | 's3'
  put(key: string, body: Buffer, contentType: string): Promise<void>
  get(key: string): Promise<Buffer>
  // Идемпотентно: отсутствующий ключ не ошибка (так же ведёт себя S3 DeleteObject).
  delete(key: string): Promise<void>
}

const SEGMENTS = /^[a-z0-9._-]+(\/[a-z0-9._-]+)*$/

// Ключи генерирует сервер, но проверяем всегда: это последняя защита от выхода за корень хранилища.
export function assertStorageKey(key: string): void {
  const ok =
    key.length <= 512 && SEGMENTS.test(key) && !key.includes('..') && !key.split('/').includes('.')
  if (!ok) throw new Error('недопустимый ключ хранилища')
}
