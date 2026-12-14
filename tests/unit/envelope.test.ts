import { randomBytes, randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { decryptFile, decryptName, encryptFile, encryptName, rewrapDek } from '@/server/crypto/envelope'

const KEK = randomBytes(32)
const OTHER_KEK = randomBytes(32)
const ID = randomUUID()
const PLAIN = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(4096)])

function flipByte(buf: Buffer, at = 0): Buffer {
  const copy = Buffer.from(buf)
  copy[at] ^= 0x01
  return copy
}

describe('encryptFile / decryptFile', () => {
  it('расшифровка возвращает исходные байты', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(decryptFile(ID, rec, KEK).equals(PLAIN)).toBe(true)
  })

  it('работает с пустым файлом', () => {
    const rec = encryptFile(ID, Buffer.alloc(0), KEK)
    expect(decryptFile(ID, rec, KEK).length).toBe(0)
  })

  it('шифртекст не содержит открытого текста, размеры полей по схеме', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(rec.cipher.length).toBe(PLAIN.length)
    expect(rec.cipher.includes(PLAIN.subarray(0, 32))).toBe(false)
    expect(rec.iv.length).toBe(12)
    expect(rec.tag.length).toBe(16)
    expect(rec.dekIv.length).toBe(12)
    expect(rec.dekWrapped.length).toBe(32 + 16) // DEK ‖ тег обёртки
  })

  it('на каждый файл новый DEK и новые IV', () => {
    const a = encryptFile(ID, PLAIN, KEK)
    const b = encryptFile(ID, PLAIN, KEK)
    expect(a.cipher.equals(b.cipher)).toBe(false)
    expect(a.iv.equals(b.iv)).toBe(false)
    expect(a.dekIv.equals(b.dekIv)).toBe(false)
    expect(a.dekWrapped.equals(b.dekWrapped)).toBe(false)
  })

  it.each([
    ['cipher', 0],
    ['cipher', PLAIN.length - 1],
    ['iv', 0],
    ['tag', 15],
    ['dekWrapped', 0],
    ['dekWrapped', 47], // последний байт тега обёртки
    ['dekIv', 11],
  ] as const)('изменённый байт в %s (позиция %i) даёт исключение', (field, at) => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(() => decryptFile(ID, { ...rec, [field]: flipByte(rec[field], at) }, KEK)).toThrow()
  })

  it('усечённый тег отклоняется', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(() => decryptFile(ID, { ...rec, tag: rec.tag.subarray(0, 12) }, KEK)).toThrow()
  })

  it('IV не из 12 байт отклоняется', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(() => decryptFile(ID, { ...rec, iv: Buffer.concat([rec.iv, Buffer.alloc(4)]) }, KEK)).toThrow()
  })

  it('чужой KEK даёт исключение', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(() => decryptFile(ID, rec, OTHER_KEK)).toThrow()
  })

  it('KEK не из 32 байт отклоняется', () => {
    expect(() => encryptFile(ID, PLAIN, randomBytes(16))).toThrow()
  })

  it('запись другого документа (другой id) не расшифровывается', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(() => decryptFile(randomUUID(), rec, KEK)).toThrow()
  })

  it('шифртекст нельзя пересадить под обёрнутый DEK другого документа', () => {
    const otherId = randomUUID()
    const a = encryptFile(ID, PLAIN, KEK)
    const b = encryptFile(otherId, PLAIN, KEK)
    expect(() => decryptFile(otherId, { ...b, dekWrapped: a.dekWrapped, dekIv: a.dekIv }, KEK)).toThrow()
  })
})

describe('encryptName / decryptName', () => {
  const NAME = 'Договор №12 — ООО «Ромашка».pdf'

  it('расшифровка возвращает исходное имя (UTF-8)', () => {
    const rec = encryptName(ID, NAME, KEK)
    expect(decryptName(ID, rec, KEK)).toBe(NAME)
  })

  it('nameEnc = шифртекст ‖ тег, nameIv 12 байт', () => {
    const rec = encryptName(ID, NAME, KEK)
    expect(rec.nameEnc.length).toBe(Buffer.byteLength(NAME) + 16)
    expect(rec.nameIv.length).toBe(12)
  })

  it.each([
    ['nameEnc', 0],
    ['nameEnc', -1], // байт тега
    ['nameIv', 0],
  ] as const)('изменённый байт в %s (позиция %i) даёт исключение', (field, at) => {
    const rec = encryptName(ID, NAME, KEK)
    const pos = at < 0 ? rec[field].length + at : at
    expect(() => decryptName(ID, { ...rec, [field]: flipByte(rec[field], pos) }, KEK)).toThrow()
  })

  it('чужой KEK даёт исключение', () => {
    expect(() => decryptName(ID, encryptName(ID, NAME, KEK), OTHER_KEK)).toThrow()
  })

  it('имя другого документа не расшифровывается', () => {
    expect(() => decryptName(randomUUID(), encryptName(ID, NAME, KEK), KEK)).toThrow()
  })

  it('слишком короткий nameEnc отклоняется', () => {
    expect(() => decryptName(ID, { nameEnc: Buffer.alloc(8), nameIv: Buffer.alloc(12) }, KEK)).toThrow()
  })

  it('имя и файл разделены по AAD: имя не расшифровать как файл и наоборот', () => {
    const name = encryptName(ID, NAME, KEK)
    // обёрнутый DEK тем же KEK, поэтому имя можно подсунуть вместо dekWrapped
    const file = encryptFile(ID, PLAIN, KEK)
    const forged = { ...file, dekWrapped: name.nameEnc, dekIv: name.nameIv }
    expect(() => decryptFile(ID, forged, KEK)).toThrow()
    expect(() => decryptName(ID, { nameEnc: file.dekWrapped, nameIv: file.dekIv }, KEK)).toThrow()
  })
})

describe('rewrapDek', () => {
  it('после смены KEK файл расшифровывается новым ключом, а старым нет', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    const rewrapped = rewrapDek({ id: ID, ...rec }, KEK, OTHER_KEK)
    const updated = { ...rec, ...rewrapped }
    expect(decryptFile(ID, updated, OTHER_KEK).equals(PLAIN)).toBe(true)
    expect(() => decryptFile(ID, updated, KEK)).toThrow()
  })

  it('берёт новый IV обёртки и не трогает шифртекст файла', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    const rewrapped = rewrapDek({ id: ID, ...rec }, KEK, OTHER_KEK)
    expect(Object.keys(rewrapped).sort()).toEqual(['dekIv', 'dekWrapped'])
    expect(rewrapped.dekIv.equals(rec.dekIv)).toBe(false)
  })

  it('с неверным старым KEK падает', () => {
    const rec = encryptFile(ID, PLAIN, KEK)
    expect(() => rewrapDek({ id: ID, ...rec }, randomBytes(32), OTHER_KEK)).toThrow()
  })
})

describe('KEK по умолчанию из DOCS_KEK', () => {
  it('без явного ключа берёт DOCS_KEK из окружения', async () => {
    vi.resetModules()
    vi.stubEnv('DATABASE_URL', 'postgres://u:p@localhost:5432/db')
    vi.stubEnv('DOCS_KEK', KEK.toString('base64'))
    vi.stubEnv('STORAGE_DRIVER', 'fs')
    try {
      const fresh = await import('@/server/crypto/envelope')
      const rec = fresh.encryptFile(ID, PLAIN)
      expect(decryptFile(ID, rec, KEK).equals(PLAIN)).toBe(true)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
