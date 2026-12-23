import 'server-only'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { parseBuffer } from 'music-metadata'
import { audioCandidates, metaFromName, sniffAudio } from '@/lib/music/files'
import { MAX_TEXT } from '@/lib/music/types'
import { getDb } from './db/client'
import { tracks } from './db/schema'
import { coverKey, removeFiles, trackKey } from './music-store'
import { getStorage } from './storage'
import { toCoverWebp } from './works-image'

// Приём музыки из Telegram. Права проверяет middleware бота. Отправка в music-send.ts: она тянет getBot, а этот
// модуль импортируют обработчики бота (вместе был бы цикл импортов).

export const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024 // потолок getFile

export async function findByUniqueId(uniqueId: string): Promise<boolean> {
  const [row] = await getDb().select({ id: tracks.id }).from(tracks).where(eq(tracks.tgUniqueId, uniqueId))
  return !!row
}

export type Incoming = {
  body: Buffer
  fileName: string
  declaredMime: string
  uniqueId: string
  /** Только для сообщения-аудио: file_id документа sendAudio не примет. */
  fileId?: string
  title?: string
  performer?: string
  duration?: number
  thumbnail?: Buffer | null
}

// Теги самого файла: у документа их нет в сообщении.
async function fileTags(body: Buffer, mimeType: string) {
  try {
    const { common, format } = await parseBuffer(body, { mimeType, size: body.length }, { duration: true })
    return { title: common.title, performer: common.artist, album: common.album, duration: format.duration, picture: common.picture?.[0]?.data }
  } catch {
    return {}
  }
}

const clean = (s: string | undefined) => s?.trim().slice(0, MAX_TEXT) ?? ''

export async function importAudio(input: Incoming): Promise<{ result: 'added'; title: string; artist: string } | { result: 'duplicate' } | { result: 'format' }> {
  const { body } = input
  const mime = audioCandidates(input.fileName, input.declaredMime).find((m) => sniffAudio(body.subarray(0, 12), m))
  if (!mime) return { result: 'format' }
  const tags = await fileTags(body, mime)
  const named = input.fileName ? metaFromName(input.fileName) : { title: 'Без названия', artist: '' }
  const title = clean(input.title) || clean(tags.title) || named.title
  const artist = clean(input.performer) || clean(tags.performer) || named.artist
  const id = randomUUID()
  let cover: Buffer | null = null
  // Обложка внутри файла крупнее миниатюры Telegram (до 320 пикселей).
  for (const image of [tags.picture, input.thumbnail]) if (image && !cover) cover = await toCoverWebp(Buffer.from(image)).catch(() => null)
  try {
    // Сначала файлы, потом сразу готовая запись: сбой хранилища не оставляет трека.
    await getStorage().put(trackKey(id), body, mime)
    if (cover) await getStorage().put(coverKey(id), cover, 'image/webp')
    const [row] = await getDb()
      .insert(tracks)
      .values({
        id, title, artist, mime, album: clean(tags.album), size: body.length, cover: !!cover, status: 'ready', source: 'bot',
        duration: input.duration || tags.duration || 0,
        tgUniqueId: input.uniqueId,
        tgFileId: mime === 'audio/mpeg' || mime === 'audio/mp4' ? input.fileId : undefined,
      })
      .onConflictDoNothing()
      .returning({ id: tracks.id })
    if (row) return { result: 'added', title, artist }
  } catch (e) {
    await removeFiles(id).catch(() => {})
    throw e
  }
  await removeFiles(id)
  return { result: 'duplicate' }
}
