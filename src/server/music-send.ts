import 'server-only'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { GrammyError, InputFile, type Bot } from 'grammy'
import sharp from 'sharp'
import { getEnv } from '@/env'
import { getBot } from './bot/bot'
import { redact } from './bot/log'
import { getDb } from './db/client'
import { tracks } from './db/schema'
import { coverKey, logStorageError, trackId, trackKey } from './music-store'
import { getStorage } from './storage'
import { createRateLimiter } from './track'

// Отправка трека владельцу в чат. Права проверяют вызывающие: action кабинета и tmaGuarded.
const MAX_SEND_BYTES = 50 * 1024 * 1024 // потолок отправки файла ботом

// ----- Отправка владельцу -----

export const sendLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 })

export type SendResult = { ok: true } | { ok: false; status: 404 | 413 | 429 | 502 | 503; error: string }
const refuse = (status: 404 | 413 | 429 | 502 | 503, error: string): SendResult => ({ ok: false, status, error })

type Row = typeof tracks.$inferSelect

// sendAudio принимает только mp3 и m4a, остальное уходит файлом.
const asAudio = (mime: string) => mime === 'audio/mpeg' || mime === 'audio/mp4'
const EXT: Record<string, string> = { 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/flac': 'flac', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/aac': 'aac' }

async function thumbnail(row: Row): Promise<InputFile | undefined> {
  if (!row.cover) return
  try {
    // Требования Telegram: JPEG до 200 КБ и не больше 320 пикселей.
    const jpeg = await sharp(await getStorage().get(coverKey(row.id))).resize(320, 320, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer()
    return new InputFile(jpeg, 'cover.jpg')
  } catch (e) {
    logStorageError('обложка для Telegram не получена', e)
  }
}

async function deliver(bot: Bot, chat: number, row: Row, file: InputFile | string) {
  const thumb = typeof file === 'string' ? undefined : await thumbnail(row)
  if (!asAudio(row.mime)) {
    const sent = await bot.api.sendDocument(chat, file, { caption: [row.artist, row.title].filter(Boolean).join(' — '), ...(thumb && { thumbnail: thumb }) })
    return sent.document
  }
  const sent = await bot.api.sendAudio(chat, file, {
    title: row.title,
    ...(row.artist && { performer: row.artist }),
    ...(row.duration && { duration: Math.round(row.duration) }),
    ...(thumb && { thumbnail: thumb }),
  })
  return sent.audio
}

export async function sendTrack(id: unknown): Promise<SendResult> {
  const parsed = trackId.safeParse(id)
  if (!parsed.success) return refuse(404, 'Трек не найден.')
  const bot = getBot()
  const owner = getEnv().OWNER_TG_ID
  if (!bot || !owner) return refuse(503, 'Бот не подключён.')
  const db = getDb()
  const [row] = await db.select().from(tracks).where(and(eq(tracks.id, parsed.data), eq(tracks.status, 'ready')))
  if (!row) return refuse(404, 'Трек не найден.')
  if (!row.tgFileId && row.size > MAX_SEND_BYTES) return refuse(413, 'Файл больше 50 МБ: бот такие не отправляет.')
  if (!sendLimiter.hit('owner')) return refuse(429, 'Слишком часто. Подождите минуту.')
  // Правка трека во время отправки не должна вернуть старый file_id; updatedAt при этом не меняется.
  const same = and(eq(tracks.id, row.id), sql`date_trunc('milliseconds', ${tracks.updatedAt}) = ${row.updatedAt.toISOString()}`)
  const remember = (values: { tgFileId: string | null }) => db.update(tracks).set({ ...values, updatedAt: sql`${tracks.updatedAt}` }).where(same)
  try {
    if (row.tgFileId) {
      try {
        await deliver(bot, owner, row, row.tgFileId)
        return { ok: true }
      } catch (e) {
        if (!(e instanceof GrammyError && e.error_code === 400)) throw e
        await remember({ tgFileId: null }) // устарел: отправляем файл заново
        if (row.size > MAX_SEND_BYTES) return refuse(413, 'Файл больше 50 МБ: бот такие не отправляет.')
      }
    }
    const name = `${[row.artist, row.title].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim() || 'track'}.${EXT[row.mime] ?? 'bin'}`
    const sent = await deliver(bot, owner, row, new InputFile(await getStorage().get(trackKey(row.id)), name))
    if (sent) {
      await remember({ tgFileId: sent.file_id })
      // Свой же трек, пересланный боту, не должен добавиться второй раз.
      await db
        .update(tracks)
        .set({ tgUniqueId: sent.file_unique_id, updatedAt: sql`${tracks.updatedAt}` })
        .where(and(eq(tracks.id, row.id), isNull(tracks.tgUniqueId)))
        .catch(() => {})
    }
    return { ok: true }
  } catch (e) {
    console.error('music: не удалось отправить трек', redact(e, bot.token))
    return refuse(502, 'Telegram не принял файл. Попробуйте ещё раз.')
  }
}
