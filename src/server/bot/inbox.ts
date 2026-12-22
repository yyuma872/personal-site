import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, eq, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { fileBlock, imageBlock, noteBlock } from '@/lib/bot'
import { getDb } from '@/server/db/client'
import { botStatus, pages } from '@/server/db/schema'
import { inboxFileUrl } from '@/server/inbox-file'
import { imageKey, imageUrl } from '@/server/kb-image'
import { extractPlain } from '@/server/kb-text'
import { getStorage } from '@/server/storage'
import { toPublicWebp } from '@/server/works-image'
import { getState, INBOX_KEY } from './status'

// «Входящие»: страница базы знаний в корне. Бот пишет в неё напрямую (kb.ts требует сессию кабинета, у бота её нет),
// владелец уже проверен в middleware бота. Правила записи те же, что у savePage: условие version в UPDATE.
const TITLE = 'Входящие'
const INBOX_LOCK = 7_002_002
const MAX_ATTEMPTS = 3
const MAX_CONTENT_BYTES = 1024 * 1024
const uuid = z.string().uuid()

// Находит страницу или создаёт заново (удалили). Lock: два параллельных вызова не создадут две страницы.
export function getInboxPageId(): Promise<string> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${INBOX_LOCK})`)
    const [st] = await tx.select().from(botStatus).where(eq(botStatus.key, INBOX_KEY))
    const known = uuid.safeParse(st?.value)
    if (known.success) {
      const [p] = await tx.select({ id: pages.id }).from(pages).where(and(eq(pages.id, known.data), ne(pages.kind, 'secret')))
      if (p) return p.id
    }
    const [row] = await tx
      .insert(pages)
      .values({ parentId: null, title: TITLE, position: sql`(select coalesce(max(${pages.position}) + 1, 0) from ${pages} where ${pages.parentId} is null)` })
      .returning({ id: pages.id })
    await tx.insert(botStatus).values({ key: INBOX_KEY, value: row.id }).onConflictDoUpdate({ target: botStatus.key, set: { value: row.id } })
    return row.id
  })
}

async function appendBlock(block: unknown): Promise<string> {
  const db = getDb()
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const id = await getInboxPageId()
    const [p] = await db.select({ version: pages.version, content: pages.content }).from(pages).where(eq(pages.id, id))
    if (!p) continue
    const content = [...p.content, block]
    if (Buffer.byteLength(JSON.stringify(content)) > MAX_CONTENT_BYTES) throw new Error('страница «Входящие» больше 1 МБ')
    const [row] = await db
      .update(pages)
      .set({ content, plain: extractPlain(content), version: sql`${pages.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(pages.id, id), eq(pages.version, p.version)))
      .returning({ id: pages.id })
    if (row) return row.id
  }
  throw new Error('не удалось записать во «Входящие»: страница занята')
}

export async function addInboxNote(text: string, now = new Date()): Promise<void> {
  await appendBlock(noteBlock(text, now))
}

export async function addInboxPhoto(buffer: Buffer, caption = ''): Promise<void> {
  const webp = await toPublicWebp(buffer)
  const pageId = await getInboxPageId()
  const imageId = randomUUID()
  await getStorage().put(imageKey(pageId, imageId), webp, 'image/webp')
  await appendBlock(imageBlock(imageUrl(pageId, imageId), caption))
}

// Файл лежит в private/inbox/<uuid>.<ext>; во «Входящих» имя ссылкой на GET /api/inbox/files/<uuid>.<ext> (только владелец кабинета).
export async function addInboxFile(buffer: Buffer, name: string, now = new Date()): Promise<string> {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase()
  const file = `${randomUUID()}${ext ? `.${ext}` : ''}`
  const key = `private/inbox/${file}`
  await getStorage().put(key, buffer, 'application/octet-stream')
  await appendBlock(fileBlock(name.slice(0, 200), inboxFileUrl(file), now))
  return key
}

// Последние записи «Входящих» для блока главной, новые сверху. Только чтение: страницу не создаёт.
export async function recentInbox(limit: number): Promise<string[]> {
  const known = uuid.safeParse(await getState(INBOX_KEY))
  if (!known.success) return []
  const [p] = await getDb().select({ content: pages.content }).from(pages).where(eq(pages.id, known.data))
  return (p?.content ?? [])
    .slice(-limit)
    .reverse()
    .map((b) => {
      const block = b as { type?: string; props?: { caption?: string } }
      return block.type === 'image' ? block.props?.caption || 'Фото' : extractPlain([b]).replace(/\s+/g, ' ').trim()
    })
    .filter(Boolean)
}
