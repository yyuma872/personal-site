// Чистые части картинок базы знаний: тип по сигнатуре, ключ хранилища, разбор пути. Без БД и Next, чтобы покрывались юнит-тестами.
export const MAX_KB_IMAGE_BYTES = 4 * 1024 * 1024

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp$/i

const startsWith = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((x, i) => b[at + i] === x)

// Тип только по первым байтам: имени и заявленному типу браузера не верим. SVG и прочее не проходят.
export function sniffImage(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}

export const imageKey = (pageId: string, imageId: string) => `private/kb/${pageId}/${imageId}.webp`
export const imageUrl = (pageId: string, imageId: string) => `/api/kb/images/${pageId}/${imageId}.webp`

// Путь из [...path]: ровно два сегмента, uuid страницы и uuid.webp. Всё остальное (.., лишние сегменты) даёт null.
export function parseImagePath(segments: string[]): { pageId: string; file: string } | null {
  if (segments.length !== 2) return null
  const [pageId, file] = segments
  return UUID.test(pageId) && FILE.test(file) ? { pageId, file } : null
}

export const imageIdOf = (file: string) => FILE.exec(file)![1]
