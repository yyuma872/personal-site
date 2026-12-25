import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, desc, eq, ne } from 'drizzle-orm'
import type { Category, DocItem, DocMime } from '@/lib/documents'
import { decryptFile, decryptName, encryptFile, encryptName } from '@/server/crypto/envelope'
import { getDb } from '@/server/db/client'
import { documents } from '@/server/db/schema'
import { getStorage } from '@/server/storage'

// Операции с документами без проверки прав: её делают вызывающие (actions, route handlers).
// Порядок записи: хранилище → БД (при ошибке БД объект удаляется). Удаления: хранилище → БД.

type Row = typeof documents.$inferSelect

const storageKey = (id: string) => `documents/${id}`

function toItem(row: Row): DocItem {
  return {
    id: row.id,
    name: decryptName(row.id, row),
    category: row.category,
    mime: row.mime,
    size: row.size,
    createdAt: row.createdAt.toISOString(),
    showOnSite: row.showOnSite,
  }
}

export async function createDocument(input: { name: string; category: Category; mime: DocMime; bytes: Buffer }): Promise<DocItem> {
  const id = randomUUID() // до шифрования: id входит в AAD
  const file = encryptFile(id, input.bytes)
  const key = storageKey(id)
  const storage = getStorage()
  await storage.put(key, file.cipher, 'application/octet-stream')
  try {
    const [row] = await getDb()
      .insert(documents)
      .values({
        id,
        category: input.category,
        ...encryptName(id, input.name),
        mime: input.mime,
        size: input.bytes.length,
        storageKey: key,
        dekWrapped: file.dekWrapped,
        dekIv: file.dekIv,
        iv: file.iv,
        tag: file.tag,
      })
      .returning()
    return toItem(row)
  } catch (e) {
    await storage.delete(key).catch(() => undefined)
    throw e
  }
}

// Названия зашифрованы, поэтому поиск — после расшифровки, в памяти. Документов единицы-десятки.
export async function listDocumentItems(q = ''): Promise<DocItem[]> {
  const rows = await getDb().select().from(documents).orderBy(desc(documents.createdAt))
  const items = rows.map(toItem)
  const needle = q.trim().toLocaleLowerCase('ru')
  return needle ? items.filter((d) => d.name.toLocaleLowerCase('ru').includes(needle)) : items
}

async function findRow(id: string): Promise<Row | undefined> {
  const [row] = await getDb().select().from(documents).where(eq(documents.id, id))
  return row
}

async function open(row: Row) {
  const cipher = await getStorage().get(row.storageKey)
  const body = decryptFile(row.id, { cipher, iv: row.iv, tag: row.tag, dekWrapped: row.dekWrapped, dekIv: row.dekIv })
  return { name: decryptName(row.id, row), mime: row.mime, body }
}

export async function readDocument(id: string) {
  const row = await findRow(id)
  return row ? open(row) : null
}

export async function renameDocumentById(id: string, name: string): Promise<DocItem> {
  const [row] = await getDb().update(documents).set(encryptName(id, name)).where(eq(documents.id, id)).returning()
  if (!row) throw new Error('документ не найден')
  return toItem(row)
}

const isNotFound = (e: unknown) => {
  const err = e as { code?: string; name?: string }
  return err?.code === 'ENOENT' || err?.name === 'NoSuchKey' || err?.name === 'NotFound'
}

export async function deleteDocumentById(id: string): Promise<void> {
  const row = await findRow(id)
  if (!row) return
  try {
    await getStorage().delete(row.storageKey)
  } catch (e) {
    if (!isNotFound(e)) throw e // запись остаётся: можно повторить удаление
  }
  await getDb().delete(documents).where(eq(documents.id, id))
}

// На сайте одно резюме: прежняя отметка снимается в той же транзакции.
export async function setResumeOnSite(id: string, on: boolean): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(documents).where(eq(documents.id, id)).for('update')
    if (!row) throw new Error('документ не найден')
    if (!on) {
      await tx.update(documents).set({ showOnSite: false }).where(eq(documents.id, id))
      return
    }
    if (row.category !== 'resume' || row.mime !== 'application/pdf') throw new Error('на сайт можно только PDF из раздела «Резюме»')
    await tx
      .update(documents)
      .set({ showOnSite: false })
      .where(and(eq(documents.showOnSite, true), ne(documents.id, id)))
    await tx.update(documents).set({ showOnSite: true, locale: 'ru' }).where(eq(documents.id, id))
  })
}

// Публичное резюме. Отметка могла остаться со времён двух языков, поэтому русская версия первой, иначе любая.
export async function getPublicResume() {
  const [row] = await getDb()
    .select()
    .from(documents)
    .where(and(eq(documents.category, 'resume'), eq(documents.showOnSite, true), eq(documents.mime, 'application/pdf')))
    .orderBy(desc(documents.locale))
    .limit(1)
  return row ? open(row) : null
}
