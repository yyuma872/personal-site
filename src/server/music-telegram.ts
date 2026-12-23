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

// Разбираем только начало файла: подготовленный файл на 20 МБ занимал бы сервер больше минуты (аудит плеера, находка 1).
// mp3 и aac: ровно блок ID3, дальше библиотека ищет кадры побайтно. wav: тегов почти не бывает, не разбираем.
// m4a: только блок moov, он бывает и в конце файла. Чего не нашли, берём из имени файла; длительность тогда даёт сообщение Telegram или сам плеер.
const MAX_ID3 = 10 * 1024 * 1024
const MAX_HEAD = 2 * 1024 * 1024
function mp4Head(body: Buffer): Buffer | null {
  const parts: Buffer[] = []
  for (let at = 0, n = 0; n < 64 && at + 8 <= body.length; n++) {
    const size = body.readUInt32BE(at)
    const type = body.toString('latin1', at + 4, at + 8)
    if (size < 8 || at + size > body.length) break
    if (type === 'ftyp' || type === 'moov') parts.push(body.subarray(at, at + size))
    if (type === 'moov') break
    at += size
  }
  const head = Buffer.concat(parts)
  return head.length <= MAX_HEAD ? head : null
}
function tagPart(body: Buffer, mimeType: string): Buffer | null {
  if (mimeType === 'audio/wav') return null
  if (mimeType === 'audio/mp4') return mp4Head(body)
  if (mimeType !== 'audio/mpeg' && mimeType !== 'audio/aac') return body.subarray(0, MAX_HEAD)
  if (body.length < 10 || body.toString('latin1', 0, 3) !== 'ID3') return null
  const size = 10 + [6, 7, 8, 9].reduce((n, i) => n * 128 + (body[i] & 127), 0)
  return size <= Math.min(body.length, MAX_ID3) ? body.subarray(0, size) : null
}

// Теги самого файла: у документа их нет в сообщении.
async function fileTags(file: Buffer, mimeType: string) {
  const body = tagPart(file, mimeType)
  if (!body) return {}
  try {
    const { common, format } = await parseBuffer(body, { mimeType, size: body.length }, { duration: true })
    return { title: common.title, performer: common.artist, album: common.album, duration: format.duration, picture: common.picture?.[0]?.data }
  } catch {
    return {}
  }
}

// Нулевой байт Postgres не примет, и Telegram слал бы сообщение снова и снова.
const clean = (s: string | undefined) => s?.replaceAll('\u0000', '').trim().slice(0, MAX_TEXT) ?? ''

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
