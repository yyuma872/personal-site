import { describe, expect, it } from 'vitest'
import { checkUpload, contentDisposition, isUuid, MAX_DOC_BYTES, sanitizeName, sniffMime, UploadError } from '@/server/docs/file'

const PDF = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n')
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46])
const EXE = Buffer.from('MZ\x90\x00\x03\x00\x00\x00')

const status = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof UploadError) return e.status
    throw e
  }
  return 200
}

describe('sniffMime', () => {
  it('узнаёт PDF, PNG и JPEG по сигнатуре', () => {
    expect(sniffMime(PDF)).toBe('application/pdf')
    expect(sniffMime(PNG)).toBe('image/png')
    expect(sniffMime(JPG)).toBe('image/jpeg')
  })
  it('остальное и обрезки сигнатуры не узнаёт', () => {
    expect(sniffMime(EXE)).toBeNull()
    expect(sniffMime(Buffer.from('%PDF'))).toBeNull()
    expect(sniffMime(PNG.subarray(0, 7))).toBeNull()
    expect(sniffMime(Buffer.alloc(0))).toBeNull()
  })
})

describe('checkUpload', () => {
  it('принимает файл, если сигнатура, расширение и заявленный тип сходятся', () => {
    expect(checkUpload({ name: 'a.pdf', type: 'application/pdf', bytes: PDF })).toBe('application/pdf')
    expect(checkUpload({ name: 'b.PNG', type: '', bytes: PNG })).toBe('image/png')
    expect(checkUpload({ name: 'c.jpeg', type: 'image/jpeg', bytes: JPG })).toBe('image/jpeg')
    expect(checkUpload({ name: 'd.jpg', type: 'image/jpeg', bytes: JPG })).toBe('image/jpeg')
  })
  it('.pdf с содержимым PNG или EXE — 415', () => {
    expect(status(() => checkUpload({ name: 'x.pdf', type: 'application/pdf', bytes: PNG }))).toBe(415)
    expect(status(() => checkUpload({ name: 'x.pdf', type: 'application/pdf', bytes: EXE }))).toBe(415)
  })
  it('настоящий PDF с чужим расширением или заявленным типом — 415', () => {
    expect(status(() => checkUpload({ name: 'x.png', type: '', bytes: PDF }))).toBe(415)
    expect(status(() => checkUpload({ name: 'x', type: '', bytes: PDF }))).toBe(415)
    expect(status(() => checkUpload({ name: 'x.pdf', type: 'image/png', bytes: PDF }))).toBe(415)
  })
  it('больше 4 МБ — 413, ровно 4 МБ можно', () => {
    const big = Buffer.concat([PDF, Buffer.alloc(MAX_DOC_BYTES - PDF.length + 1)])
    expect(status(() => checkUpload({ name: 'x.pdf', type: 'application/pdf', bytes: big }))).toBe(413)
    expect(status(() => checkUpload({ name: 'x.pdf', type: 'application/pdf', bytes: big.subarray(0, MAX_DOC_BYTES) }))).toBe(200)
  })
})

describe('sanitizeName', () => {
  it('NFC, без управляющих символов, слэшей и bidi-переключателей, обрезка по краям', () => {
    expect(sanitizeName('  Договор\u0000 №1/2\\3.pdf  ')).toBe('Договор №123.pdf')
    expect(sanitizeName('é.pdf')).toBe('é.pdf')
    expect(sanitizeName('evil‮fdp.exe')).toBe('evilfdp.exe')
  })
  it('не длиннее 200 символов и не рвёт суррогатные пары', () => {
    expect(Array.from(sanitizeName('я'.repeat(300)))).toHaveLength(200)
    const s = sanitizeName('a' + '😀'.repeat(250))
    expect(Array.from(s)).toHaveLength(200)
    expect(s.isWellFormed()).toBe(true)
  })
  it('пустое после чистки — пустая строка', () => {
    expect(sanitizeName(' \u0007/ ')).toBe('')
  })
})

describe('contentDisposition', () => {
  it('inline и attachment с filename*=UTF-8 и ASCII-запасом без кавычек', () => {
    expect(contentDisposition('Договор "А".pdf', false)).toBe(
      `inline; filename="_______ ___.pdf"; filename*=UTF-8''${encodeURIComponent('Договор "А".pdf')}`,
    )
    expect(contentDisposition("it's (1).pdf", true)).toBe(`attachment; filename="it's (1).pdf"; filename*=UTF-8''it%27s%20%281%29.pdf`)
  })
})

describe('isUuid', () => {
  it('только uuid', () => {
    expect(isUuid('6f1c1f0e-3b8a-4c62-9f0e-6a2b1b7c9d10')).toBe(true)
    expect(isUuid('../etc/passwd')).toBe(false)
    expect(isUuid('6f1c1f0e3b8a4c629f0e6a2b1b7c9d10')).toBe(false)
  })
})
