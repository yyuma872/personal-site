import 'server-only'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { getEnv } from '@/env'
import { KEY_BYTES } from './kek'

// Конвертное шифрование документов (architecture.md §2.3), только node:crypto.
// Файл: AES-256-GCM случайным DEK. DEK и имя файла: AES-256-GCM ключом KEK.
// AAD привязывает каждый шифртекст к id документа и к его роли (файл, DEK, имя),
// поэтому поля нельзя переставить ни между записями, ни между колонками одной записи.

const ALG = 'aes-256-gcm'
const IV_BYTES = 12
const TAG_BYTES = 16

export type FileRecord = { cipher: Buffer; iv: Buffer; tag: Buffer; dekWrapped: Buffer; dekIv: Buffer }
export type WrappedDek = { dekWrapped: Buffer; dekIv: Buffer }
export type NameRecord = { nameEnc: Buffer; nameIv: Buffer }

const aad = {
  file: (id: string) => Buffer.from(id, 'utf8'),
  dek: (id: string) => Buffer.from(`dek:${id}`, 'utf8'),
  name: (id: string) => Buffer.from(`name:${id}`, 'utf8'),
}

const defaultKek = () => getEnv().DOCS_KEK

function seal(key: Buffer, plain: Buffer, ad: Buffer) {
  if (key.length !== KEY_BYTES) throw new Error('ключ должен быть 32 байта')
  const iv = randomBytes(IV_BYTES)
  const c = createCipheriv(ALG, key, iv, { authTagLength: TAG_BYTES }).setAAD(ad)
  const cipher = Buffer.concat([c.update(plain), c.final()])
  return { cipher, iv, tag: c.getAuthTag() }
}

function open(key: Buffer, cipher: Buffer, iv: Buffer, tag: Buffer, ad: Buffer): Buffer {
  if (key.length !== KEY_BYTES) throw new Error('ключ должен быть 32 байта')
  // Длины проверяем сами: короткий тег ослабляет GCM, а нестандартный IV Node примет молча.
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error('повреждённая запись документа')
  const d = createDecipheriv(ALG, key, iv, { authTagLength: TAG_BYTES }).setAAD(ad)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(cipher), d.final()])
}

// Формат «шифртекст ‖ тег» для DEK и имени: так схема БД обходится без отдельных колонок тега.
function sealJoined(key: Buffer, plain: Buffer, ad: Buffer) {
  const { cipher, iv, tag } = seal(key, plain, ad)
  return { joined: Buffer.concat([cipher, tag]), iv }
}

function openJoined(key: Buffer, joined: Buffer, iv: Buffer, ad: Buffer): Buffer {
  if (joined.length < TAG_BYTES) throw new Error('повреждённая запись документа')
  const cut = joined.length - TAG_BYTES
  return open(key, joined.subarray(0, cut), iv, joined.subarray(cut), ad)
}

function wrapDek(id: string, dek: Buffer, kek: Buffer): WrappedDek {
  const { joined, iv } = sealJoined(kek, dek, aad.dek(id))
  return { dekWrapped: joined, dekIv: iv }
}

function unwrapDek(id: string, rec: WrappedDek, kek: Buffer): Buffer {
  const dek = openJoined(kek, rec.dekWrapped, rec.dekIv, aad.dek(id))
  if (dek.length !== KEY_BYTES) throw new Error('повреждённая запись документа')
  return dek
}

export function encryptFile(id: string, plain: Buffer, kek: Buffer = defaultKek()): FileRecord {
  const dek = randomBytes(KEY_BYTES)
  try {
    const { cipher, iv, tag } = seal(dek, plain, aad.file(id))
    return { cipher, iv, tag, ...wrapDek(id, dek, kek) }
  } finally {
    dek.fill(0)
  }
}

export function decryptFile(id: string, rec: FileRecord, kek: Buffer = defaultKek()): Buffer {
  const dek = unwrapDek(id, rec, kek)
  try {
    return open(dek, rec.cipher, rec.iv, rec.tag, aad.file(id))
  } finally {
    dek.fill(0)
  }
}

export function encryptName(id: string, name: string, kek: Buffer = defaultKek()): NameRecord {
  const { joined, iv } = sealJoined(kek, Buffer.from(name, 'utf8'), aad.name(id))
  return { nameEnc: joined, nameIv: iv }
}

export function decryptName(id: string, rec: NameRecord, kek: Buffer = defaultKek()): string {
  return openJoined(kek, rec.nameEnc, rec.nameIv, aad.name(id)).toString('utf8')
}

// Смена KEK: перешифровываются только DEK, файлы в хранилище не трогаются (§2.3, п. 4).
// Имена зашифрованы KEK напрямую, их при смене KEK перешифровывают через decryptName/encryptName.
export function rewrapDek(rec: WrappedDek & { id: string }, oldKek: Buffer, newKek: Buffer): WrappedDek {
  const dek = unwrapDek(rec.id, rec, oldKek)
  try {
    return wrapDek(rec.id, dek, newKek)
  } finally {
    dek.fill(0)
  }
}
