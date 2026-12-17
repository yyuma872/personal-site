// Чистые проверки загружаемого файла: без БД и Next, чтобы покрывались юнит-тестами.
import { MAX_DOC_BYTES, type DocMime } from '@/lib/documents'

export { MAX_DOC_BYTES }

export class UploadError extends Error {
  constructor(
    readonly status: 400 | 413 | 415,
    message: string,
  ) {
    super(message)
    this.name = 'UploadError'
  }
}

const SIGNATURES: [DocMime, number[]][] = [
  ['application/pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['image/jpeg', [0xff, 0xd8, 0xff]],
]

const EXT: Record<string, DocMime> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }

// Тип только по первым байтам: расширению и заявленному типу браузера не верим.
export function sniffMime(bytes: Uint8Array): DocMime | null {
  for (const [mime, sig] of SIGNATURES) {
    if (bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b)) return mime
  }
  return null
}

// Сигнатура должна совпасть и с расширением, и с заявленным типом (если браузер его прислал).
export function checkUpload({ name, type, bytes }: { name: string; type: string; bytes: Uint8Array }): DocMime {
  if (bytes.length > MAX_DOC_BYTES) throw new UploadError(413, 'файл больше 4 МБ')
  const mime = sniffMime(bytes)
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase()
  const declared = type === 'image/jpg' ? 'image/jpeg' : type
  if (!mime || !ext || EXT[ext] !== mime || (declared && declared !== mime)) {
    throw new UploadError(415, 'нужен PDF, PNG или JPG')
  }
  return mime
}

const NAME_MAX = 200
// Управляющие символы, слэши и переключатели направления текста (подмена «fdp.exe» под «exe.pdf»).
const BAD = /[\p{Cc}/\\\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu

export function sanitizeName(raw: string): string {
  const clean = raw.normalize('NFC').replace(BAD, '').trim()
  return Array.from(clean).slice(0, NAME_MAX).join('').trim()
}

// RFC 6266 и RFC 8187: ASCII-запас в filename и точное имя в filename*.
export function contentDisposition(name: string, attachment: boolean): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const exact = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return `${attachment ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${exact}`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (s: string) => UUID.test(s)
