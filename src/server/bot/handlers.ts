import 'server-only'
import { eq } from 'drizzle-orm'
import type { Bot, Context } from 'grammy'
import { getDb } from '@/server/db/client'
import { processedUpdates } from '@/server/db/schema'
import { audioCandidates } from '@/lib/music/files'
import { MAX_KB_IMAGE_BYTES } from '@/server/kb-image'
import { findByUniqueId, importAudio, MAX_DOWNLOAD_BYTES } from '@/server/music-telegram'
import { addInboxFile, addInboxNote, addInboxPhoto } from './inbox'
import { redact } from './log'
import { touchLastUpdate } from './status'

const MAX_FILE_BYTES = 4 * 1024 * 1024
const MAX_PHOTO_BYTES = 20 * 1024 * 1024 // потолок getFile у Telegram
const DOWNLOAD_TIMEOUT_MS = 15_000
const AUDIO_TIMEOUT_MS = 30_000

const T = {
  saved: 'Сохранено во Входящие',
  foreign: 'Это личный бот',
  noDocs: 'Документы загружайте через кабинет',
  help: 'Пришлите заметку, ссылку или фото: всё попадёт во Входящие. Пришлите аудиофайл до 20 МБ: он добавится в музыку. Документы загружайте через кабинет.',
  duplicate: 'Этот трек уже есть в музыке.',
  bigAudio: 'Файл больше 20 МБ, боту Telegram такой не отдаст. Загрузите его через кабинет, раздел «Музыка».',
  badAudio: 'Не получилось добавить: такой формат не поддерживается. Подходят mp3, m4a, flac, wav, ogg и aac.',
  unsupported: 'Пришлите текст, ссылку или фото.',
}

// Скачивание файла Telegram. Ошибки пересобираем: сообщение сети может содержать URL с токеном.
async function download(ctx: Context, fileId: string, max: number, timeout = DOWNLOAD_TIMEOUT_MS): Promise<Buffer> {
  const token = ctx.api.token
  try {
    const file = await ctx.api.getFile(fileId)
    if (!file.file_path) throw new Error('нет file_path')
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`, { signal: AbortSignal.timeout(timeout) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > max) throw new Error('файл больше лимита')
    return buf
  } catch (e) {
    throw new Error(`не удалось получить файл из Telegram: ${redact(e, token)}`)
  }
}

// Ответ после записи: его сбой не должен ронять обработку, иначе повтор доставки продублирует заметку.
async function say(ctx: Context, text: string): Promise<void> {
  try {
    await ctx.reply(text)
  } catch (e) {
    console.error('bot: не удалось ответить', redact(e, ctx.api.token))
  }
}

type AudioFile = {
  file_id: string
  file_unique_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
  thumbnail?: { file_id: string }
  title?: string
  performer?: string
  duration?: number
}

async function addTrack(ctx: Context, a: AudioFile, fromAudio: boolean): Promise<void> {
  if ((a.file_size ?? 0) > MAX_DOWNLOAD_BYTES) return say(ctx, T.bigAudio)
  if (await findByUniqueId(a.file_unique_id)) return say(ctx, T.duplicate)
  let body: Buffer
  try {
    body = await download(ctx, a.file_id, MAX_DOWNLOAD_BYTES, AUDIO_TIMEOUT_MS)
  } catch (e) {
    if (String(e).includes('больше лимита')) return say(ctx, T.bigAudio)
    throw e
  }
  // Без обложки трек всё равно нужен.
  const thumbnail = a.thumbnail ? await download(ctx, a.thumbnail.file_id, MAX_KB_IMAGE_BYTES).catch(() => null) : null
  const res = await importAudio({
    body,
    fileName: a.file_name ?? '',
    declaredMime: a.mime_type ?? '',
    uniqueId: a.file_unique_id,
    fileId: fromAudio ? a.file_id : undefined,
    title: a.title,
    performer: a.performer,
    duration: a.duration,
    thumbnail,
  })
  if (res.result === 'duplicate') return say(ctx, T.duplicate)
  if (res.result === 'format') return say(ctx, T.badAudio)
  await say(ctx, `Добавлено в музыку: ${[res.artist, res.title].filter(Boolean).join(' — ')}`)
}

export function registerHandlers(bot: Bot, ownerId: number): void {
  // 1. Идемпотентность: повтор update_id пропускаем. При ошибке отметку снимаем, чтобы повтор Telegram сработал.
  bot.use(async (ctx, next) => {
    const db = getDb()
    const id = ctx.update.update_id
    const [row] = await db.insert(processedUpdates).values({ updateId: id }).onConflictDoNothing().returning()
    if (!row) return
    try {
      await touchLastUpdate()
      await next()
    } catch (e) {
      await db.delete(processedUpdates).where(eq(processedUpdates.updateId, id))
      throw e
    }
  })

  // 2. Только владелец, по числовому user.id. Анонимный админ группы и канал приходят с другим id или без from.
  bot.use(async (ctx, next) => {
    if (ctx.from?.id === ownerId) return next()
    if (ctx.chat?.type === 'private') await say(ctx, T.foreign)
  })

  bot.command('start', (ctx) => say(ctx, T.help))

  bot.on('message:text', async (ctx) => {
    if (ctx.message.text.startsWith('/')) return say(ctx, T.help)
    await addInboxNote(ctx.message.text)
    await say(ctx, T.saved)
  })

  bot.on('message:photo', async (ctx) => {
    const largest = ctx.message.photo.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a))
    const buf = await download(ctx, largest.file_id, Math.max(MAX_PHOTO_BYTES, MAX_KB_IMAGE_BYTES))
    await addInboxPhoto(buf, ctx.message.caption ?? '')
    await say(ctx, T.saved)
  })

  bot.on('message:audio', (ctx) => addTrack(ctx, ctx.message.audio, true))

  bot.on('message:document', async (ctx) => {
    const d = ctx.message.document
    if (audioCandidates(d.file_name ?? '', d.mime_type ?? '').length) return addTrack(ctx, d, false)
    const isPdf = d.mime_type === 'application/pdf' || /\.pdf$/i.test(d.file_name ?? '')
    if (isPdf || (d.file_size ?? 0) > MAX_FILE_BYTES) return say(ctx, T.noDocs)
    // file_size может не прийти: границу проверяет download по фактическому размеру.
    let buf: Buffer
    try {
      buf = await download(ctx, d.file_id, MAX_FILE_BYTES)
    } catch (e) {
      if (String(e).includes('больше лимита')) return say(ctx, T.noDocs)
      throw e
    }
    await addInboxFile(buf, d.file_name ?? 'файл')
    await say(ctx, T.saved)
  })

  bot.on('message', (ctx) => say(ctx, T.unsupported))
}
