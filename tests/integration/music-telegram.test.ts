import { rm } from 'node:fs/promises'
import path from 'node:path'
import { sign } from '@tma.js/init-data-node'
import { eq } from 'drizzle-orm'
import { InputFile, type Bot } from 'grammy'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeWave, analyzeWave } from '@/lib/music/wave'
import { getDb, getPool } from '@/server/db/client'
import { botStatus, pages, playlists, processedUpdates, tracks } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'
import type { Storage } from '@/server/storage/types'

const TOKEN = '123456:TEST-TOKEN-abcdefghijklmnop'
process.env.TELEGRAM_BOT_TOKEN = TOKEN
process.env.TELEGRAM_WEBHOOK_SECRET = 'whsec_test-1'
process.env.OWNER_TG_ID = '42'

const harness = vi.hoisted(() => ({ bot: null as unknown, guard: null as null | 401, storage: null as unknown }))
vi.mock('@/server/bot/bot', async (orig) => ({ ...(await orig<typeof import('@/server/bot/bot')>()), getBot: () => harness.bot as Bot | null }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (harness.guard) throw new OwnerError(harness.guard)
    return { user: { id: 'owner-1' } }
  },
}))
vi.mock('@/server/storage', async (orig) => {
  const real = await orig<typeof import('@/server/storage')>()
  return { ...real, getStorage: () => (harness.storage as Storage | null) ?? real.getStorage() }
})

const { createBot } = await import('@/server/bot/bot')
const { getStorage } = await import('@/server/storage')
const music = await import('@/server/music')
const { sendLimiter } = await import('@/server/music-send')
const { mediaUrl, verifyMedia } = await import('@/server/music-sign')
const { tmaLimiter } = await import('@/server/tma-route')
const listRoute = await import('@/app/api/tma/music/route')
const streamRoute = await import('@/app/api/tma/music/[id]/stream/route')
const coverRoute = await import('@/app/api/tma/music/[id]/cover/route')
const waveRoute = await import('@/app/api/tma/music/[id]/wave/route')
const sendRoute = await import('@/app/api/tma/music/[id]/send/route')

type Call = { method: string; payload: Record<string, unknown> }
const calls: Call[] = []
let staleFileId = false
let failSend = false

function makeBot() {
  const bot = createBot(TOKEN, 42, { botInfo: { id: 1, is_bot: true, first_name: 'T', username: 'test_bot' } as never })
  bot.api.config.use(async (_prev, method, payload) => {
    const p = payload as Record<string, unknown>
    calls.push({ method, payload: p })
    if (method === 'getFile') return { ok: true, result: { file_id: p.file_id, file_unique_id: 'u', file_path: `files/${p.file_id}` } } as never
    if (method === 'sendAudio' || method === 'sendDocument') {
      if (failSend) return { ok: false, error_code: 500, description: `boom ${TOKEN}` } as never
      const file = p.audio ?? p.document
      if (staleFileId && typeof file === 'string') return { ok: false, error_code: 400, description: 'Bad Request: wrong file identifier/HTTP URL specified' } as never
      const sent = { file_id: 'SENT-ID', file_unique_id: 'SENT-U' }
      return { ok: true, result: { message_id: 1, date: 0, chat: { id: 42, type: 'private' }, ...(method === 'sendAudio' ? { audio: sent } : { document: sent }) } } as never
    }
    return { ok: true, result: { message_id: 1, date: 0, chat: { id: 42, type: 'private' } } } as never
  })
  return bot
}

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200, 1)])
const FLAC = Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(100, 2)])
const png = () => sharp({ create: { width: 90, height: 90, channels: 3, background: '#c33' } }).png().toBuffer()
let bot: Bot
let files: Record<string, Buffer> = {}
const fetchMock = vi.fn(async (url: string) => {
  const body = files[String(url).split('/').at(-1)!]
  return body ? new Response(new Uint8Array(body)) : new Response(null, { status: 404 })
})

afterAll(async () => {
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})
beforeEach(async () => {
  calls.length = 0
  files = {}
  staleFileId = failSend = false
  harness.guard = null
  harness.storage = null
  tmaLimiter.reset()
  sendLimiter.reset()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  for (const t of [playlists, tracks, processedUpdates, pages, botStatus]) await db.delete(t)
  await rm(ROOT, { recursive: true, force: true })
  bot = makeBot()
  harness.bot = bot
})

let updateId = 5000
const msg = (extra: Record<string, unknown>, uid = ++updateId, fromId = 42) => ({
  update_id: uid,
  message: { message_id: uid, date: 1_800_000_000, chat: { id: fromId, type: 'private' as const, first_name: 'X' }, from: { id: fromId, is_bot: false, first_name: 'X' }, ...extra },
})
const audio = (extra: Record<string, unknown> = {}) => ({
  file_id: 'a1', file_unique_id: 'uniq-1', duration: 215, title: 'Пачка сигарет', performer: 'Кино', mime_type: 'audio/mpeg', file_name: 'kino.mp3', file_size: MP3.length, ...extra,
})
const replies = () => calls.filter((c) => c.method === 'sendMessage').map((c) => c.payload.text)
const sends = () => calls.filter((c) => c.method === 'sendAudio' || c.method === 'sendDocument')
const rows = () => db.select().from(tracks)
const stored = (id: string) => getStorage().head(`private/music/${id}/audio`)

async function seed(values: Partial<typeof tracks.$inferInsert> = {}, body: Buffer = MP3) {
  const [row] = await db.insert(tracks).values({ title: 'Песня', artist: 'Я', size: body.length, mime: 'audio/mpeg', status: 'ready', duration: 61.4, ...values }).returning()
  await getStorage().put(`private/music/${row.id}/audio`, body, row.mime)
  return row
}

describe('бот принимает музыку', () => {
  it('аудио: файл в хранилище, трек ready из бота с тегами сообщения и обложкой', async () => {
    files = { a1: MP3, t1: await png() }
    await bot.handleUpdate(msg({ audio: audio({ thumbnail: { file_id: 't1', file_unique_id: 't', width: 90, height: 90 } }) }))
    const [t] = await rows()
    expect(t).toMatchObject({ title: 'Пачка сигарет', artist: 'Кино', duration: 215, size: MP3.length, mime: 'audio/mpeg', status: 'ready', source: 'bot', tgUniqueId: 'uniq-1', tgFileId: 'a1', cover: true })
    expect(await stored(t.id)).toEqual({ size: MP3.length })
    expect(await getStorage().head(`private/music/${t.id}/cover.webp`)).not.toBeNull()
    expect(replies()).toEqual(['Добавлено в музыку: Кино — Пачка сигарет'])
  })

  it('без title и performer имя берётся из файла', async () => {
    files = { a1: MP3 }
    await bot.handleUpdate(msg({ audio: audio({ title: undefined, performer: undefined, file_name: 'Ария - Штиль.mp3' }) }))
    expect((await rows())[0]).toMatchObject({ title: 'Штиль', artist: 'Ария' })
  })

  it('без имени файла тип берётся из сообщения', async () => {
    files = { a1: MP3 }
    await bot.handleUpdate(msg({ audio: audio({ title: undefined, performer: undefined, file_name: undefined }) }))
    expect((await rows())[0]).toMatchObject({ title: 'Без названия', artist: '', mime: 'audio/mpeg' })
  })

  it('документ с аудиотипом тоже принимается, file_id документа для отправки не запоминается', async () => {
    files = { d1: FLAC }
    await bot.handleUpdate(msg({ document: { file_id: 'd1', file_unique_id: 'ud', file_name: 'Трек.flac', mime_type: 'audio/flac', file_size: 5 * 1024 * 1024 } }))
    expect((await rows())[0]).toMatchObject({ title: 'Трек', mime: 'audio/flac', source: 'bot', tgFileId: null, tgUniqueId: 'ud' })
    expect(await db.select().from(pages)).toEqual([])
  })

  // Подготовленный файл, который владелец переслал боту (аудит плеера, находки 1–4).
  const id3Frame = (id: string, data: Buffer) => {
    const head = Buffer.alloc(10)
    head.write(id, 0, 'latin1')
    head.writeUInt32BE(data.length, 4)
    return Buffer.concat([head, data])
  }
  const id3 = (frames: Buffer) => {
    const n = frames.length
    return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]), frames])
  }
  const latin = (s: string) => Buffer.concat([Buffer.from([0]), Buffer.from(s, 'latin1')])
  const apic = (image: Buffer) => id3Frame('APIC', Buffer.concat([Buffer.from([0]), Buffer.from('image/png\0', 'latin1'), Buffer.from([3, 0]), image]))
  const asDocument = (body: Buffer, name = 'x.mp3', mime = 'audio/mpeg') => {
    files = { d1: body }
    return bot.handleUpdate(msg({ document: { file_id: 'd1', file_unique_id: `u-${name}`, file_name: name, mime_type: mime, file_size: body.length } }))
  }

  it('mp3-документ: название, исполнитель и обложка берутся из тегов', async () => {
    await asDocument(Buffer.concat([id3(Buffer.concat([id3Frame('TIT2', latin('Song')), id3Frame('TPE1', latin('Band')), apic(await png())])), MP3]))
    expect((await rows())[0]).toMatchObject({ title: 'Song', artist: 'Band', cover: true })
  })

  it('20 МБ байтов FF не занимают сервер разбором', async () => {
    const id3FF = id3(Buffer.alloc(9 * 1024 * 1024, 0xff))
    const head = { mp3: Buffer.from([0xff, 0xfb, 0x90, 0]), 'tag.mp3': id3FF, aac: Buffer.from([0xff, 0xf1, 0x50, 0x80]), flac: FLAC.subarray(0, 12), wav: Buffer.from('RIFF\xff\xff\xff\x01WAVE', 'latin1') }
    for (const [ext, start] of Object.entries(head)) {
      const at = performance.now()
      await asDocument(Buffer.concat([start, Buffer.alloc(19 * 1024 * 1024 - start.length, 0xff)]), `x.${ext}`, `audio/${ext.endsWith('mp3') ? 'mpeg' : ext}`)
      expect(performance.now() - at, ext).toBeLessThan(3000)
    }
    expect(await rows()).toHaveLength(5)
  }, 30_000)

  it('m4a больше предела разбора: теги читаются из начала и из конца файла', async () => {
    const atom = (type: string, ...parts: Buffer[]) => {
      const data = Buffer.concat(parts)
      const head = Buffer.alloc(8)
      head.writeUInt32BE(data.length + 8, 0)
      head.write(type, 4, 'latin1')
      return Buffer.concat([head, data])
    }
    const zero = (n: number) => Buffer.alloc(n)
    const text = (type: string, s: string) => atom(type, atom('data', Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]), Buffer.from(s)))
    const hdlr = atom('hdlr', zero(8), Buffer.from('mdirappl'), zero(9))
    const meta = atom('meta', zero(4), hdlr, atom('ilst', text('\xa9nam', 'Песня'), text('\xa9ART', 'Группа')))
    const ftyp = atom('ftyp', Buffer.from('M4A \0\0\0\0M4A isom', 'latin1'))
    const moov = atom('moov', atom('udta', meta))
    const mdat = atom('mdat', zero(5 * 1024 * 1024))
    await asDocument(Buffer.concat([ftyp, moov, mdat]), 'a.m4a', 'audio/mp4')
    await asDocument(Buffer.concat([ftyp, mdat, moov]), 'b.m4a', 'audio/mp4')
    expect((await rows()).map((r) => [r.title, r.artist])).toEqual([['Песня', 'Группа'], ['Песня', 'Группа']])
  })

  it('картинка-бомба и SVG в тегах отбрасываются, трек остаётся', async () => {
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: '#000' } }).png().toBuffer()
    await asDocument(Buffer.concat([id3(apic(bomb)), MP3]), 'bomb.mp3')
    await asDocument(Buffer.concat([id3(apic(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))), MP3]), 'svg.mp3')
    expect((await rows()).map((r) => r.cover)).toEqual([false, false])
  })

  it('нулевой байт в названии не ломает запись', async () => {
    files = { a1: MP3 }
    await bot.handleUpdate(msg({ audio: audio({ title: 'Пес\0ня', performer: '\0' }) }))
    expect((await rows())[0]).toMatchObject({ title: 'Песня' })
  })

  it('содержимое не похоже на формат: записи и файла нет', async () => {
    files = { a1: Buffer.from('это не музыка') }
    await bot.handleUpdate(msg({ audio: audio() }))
    expect(await rows()).toEqual([])
    expect(replies()).toEqual(['Не получилось добавить: такой формат не поддерживается. Подходят mp3, m4a, flac, wav, ogg и aac.'])
  })

  it('тот же файл второй раз не добавляется и не скачивается', async () => {
    files = { a1: MP3 }
    await bot.handleUpdate(msg({ audio: audio() }))
    fetchMock.mockClear()
    await bot.handleUpdate(msg({ audio: audio() }))
    expect(await rows()).toHaveLength(1)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(replies().at(-1)).toBe('Этот трек уже есть в музыке.')
  })

  it('повтор update не создаёт дубль и не отвечает второй раз', async () => {
    files = { a1: MP3 }
    const update = msg({ audio: audio() })
    await bot.handleUpdate(update)
    await bot.handleUpdate(update)
    expect(await rows()).toHaveLength(1)
    expect(replies()).toHaveLength(1)
  })

  it('больше 20 МБ: совет загрузить через кабинет, файл не запрашивается', async () => {
    await bot.handleUpdate(msg({ audio: audio({ file_size: 20 * 1024 * 1024 + 1 }) }))
    await bot.handleUpdate(msg({ document: { file_id: 'd', file_unique_id: 'x', file_name: 'a.flac', mime_type: 'audio/flac', file_size: 30 * 1024 * 1024 } }))
    expect(calls.some((c) => c.method === 'getFile')).toBe(false)
    expect(replies()).toEqual(Array(2).fill('Файл больше 20 МБ, боту Telegram такой не отдаст. Загрузите его через кабинет, раздел «Музыка».'))
  })

  it('сбой хранилища не оставляет запись, повтор доставки срабатывает', async () => {
    files = { a1: MP3 }
    const real = getStorage()
    harness.storage = { ...real, put: async () => Promise.reject(new Error('down')) }
    const update = msg({ audio: audio() })
    await expect(bot.handleUpdate(update)).rejects.toThrow()
    expect(await rows()).toEqual([])
    harness.storage = null
    await bot.handleUpdate(update)
    expect(await rows()).toHaveLength(1)
  })

  it('чужой ничего не добавляет', async () => {
    files = { a1: MP3 }
    await bot.handleUpdate(msg({ audio: audio() }, undefined, 7))
    expect(await rows()).toEqual([])
    expect(replies()).toEqual(['Это личный бот'])
  })

  it('обычные документы по-прежнему ограничены 4 МБ и идут во «Входящие»', async () => {
    await bot.handleUpdate(msg({ document: { file_id: 'z', file_unique_id: 'z', file_name: 'a.zip', mime_type: 'application/zip', file_size: 5 * 1024 * 1024 } }))
    expect(replies()).toEqual(['Документы загружайте через кабинет'])
    expect(await rows()).toEqual([])
  })

  it('справка упоминает музыку', async () => {
    await bot.handleUpdate(msg({ text: '/start', entities: [{ type: 'bot_command', offset: 0, length: 6 }] }))
    expect(replies()[0]).toContain('аудиофайл')
  })
})

describe('отправка в чат', () => {
  it('первая отправка: файл, название, исполнитель, длительность, обложка JPEG; file_id сохраняется', async () => {
    const t = await seed({ cover: true })
    await getStorage().put(`private/music/${t.id}/cover.webp`, await sharp(await png()).resize(800).webp().toBuffer(), 'image/webp')
    expect(await music.sendToChat(t.id)).toEqual({ ok: true })
    const [c] = sends()
    expect(c.method).toBe('sendAudio')
    expect(c.payload).toMatchObject({ chat_id: 42, title: 'Песня', performer: 'Я', duration: 61 })
    expect(c.payload.audio).toBeInstanceOf(InputFile)
    expect(c.payload.thumbnail).toBeInstanceOf(InputFile)
    const [row] = await rows()
    expect(row).toMatchObject({ tgFileId: 'SENT-ID', tgUniqueId: 'SENT-U' })
    expect(row.updatedAt).toEqual(t.updatedAt)
  })

  it('дальше отправляется по file_id, устаревший сбрасывается и файл уходит заново', async () => {
    const t = await seed({ tgFileId: 'OLD', tgUniqueId: 'orig' })
    await music.sendToChat(t.id)
    expect(sends().map((c) => c.payload.audio)).toEqual(['OLD'])
    calls.length = 0
    staleFileId = true
    expect(await music.sendToChat(t.id)).toEqual({ ok: true })
    expect(sends()).toHaveLength(2)
    expect(sends()[1].payload.audio).toBeInstanceOf(InputFile)
    expect((await rows())[0]).toMatchObject({ tgFileId: 'SENT-ID', tgUniqueId: 'orig' })
  })

  it('не mp3 и не m4a уходит файлом (sendAudio их не принимает)', async () => {
    const t = await seed({ mime: 'audio/flac' }, FLAC)
    await music.sendToChat(t.id)
    expect(sends()[0].method).toBe('sendDocument')
    expect((await rows())[0].tgFileId).toBe('SENT-ID')
  })

  it('правка названия сбрасывает file_id: в чат уходят новые теги', async () => {
    const t = await seed({ tgFileId: 'OLD' })
    await music.updateTrack(t.id, { title: 'Новое', artist: '', album: '' })
    expect((await rows())[0].tgFileId).toBeNull()
  })

  it('больше 50 МБ не отправляется', async () => {
    const t = await seed()
    await db.update(tracks).set({ size: 50 * 1024 * 1024 + 1 }).where(eq(tracks.id, t.id))
    expect(await music.sendToChat(t.id)).toMatchObject({ ok: false, error: expect.stringContaining('50 МБ') })
    expect(sends()).toEqual([])
  })

  it('чужой и неверный id: не найдено; без владельца не работает', async () => {
    expect(await music.sendToChat('x')).toMatchObject({ ok: false })
    expect(await music.sendToChat(crypto.randomUUID())).toEqual({ ok: false, error: 'Трек не найден.' })
    const t = await seed()
    harness.guard = 401
    await expect(music.sendToChat(t.id)).rejects.toThrow(OwnerError)
    expect(sends()).toEqual([])
  })

  it('лимит: не больше 10 отправок в минуту', async () => {
    const t = await seed({ tgFileId: 'OLD' })
    for (let i = 0; i < 10; i++) expect(await music.sendToChat(t.id)).toEqual({ ok: true })
    expect(await music.sendToChat(t.id)).toMatchObject({ ok: false, error: expect.stringContaining('Слишком часто') })
    expect(sends()).toHaveLength(10)
  })

  it('сбой Telegram: понятный текст, токен не в ответе и не в логе; без бота тоже ответ', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const t = await seed()
    failSend = true
    const res = await music.sendToChat(t.id)
    expect(res).toEqual({ ok: false, error: 'Telegram не принял файл. Попробуйте ещё раз.' })
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN)
    log.mockRestore()
    harness.bot = null
    expect(await music.sendToChat(t.id)).toEqual({ ok: false, error: 'Бот не подключён.' })
  })
})

const auth = (id = 42, authDate = new Date()) => `tma ${sign({ user: { id, first_name: 'X' } }, TOKEN, authDate)}`
const request = (url: string, authorization: string | null = auth(), init: RequestInit = {}) =>
  new Request(`http://localhost${url}`, { ...init, headers: { ...(authorization ? { authorization } : {}), ...(init.headers as Record<string, string>) } })
const params = (id: string) => ({ params: Promise.resolve({ id }) })

describe('API Mini App', () => {
  it('без подписи 401, чужой 403, просроченная 401: список, волна, отправка', async () => {
    const t = await seed()
    for (const [header, status] of [[null, 401], [auth(7), 403], [auth(42, new Date(Date.now() - 2 * 3600_000)), 401]] as const) {
      expect((await listRoute.GET(request('/api/tma/music', header))).status).toBe(status)
      expect((await waveRoute.GET(request(`/api/tma/music/${t.id}/wave`, header), params(t.id))).status).toBe(status)
      expect((await sendRoute.POST(request(`/api/tma/music/${t.id}/send`, header, { method: 'POST' }), params(t.id))).status).toBe(status)
    }
    expect(sends()).toEqual([])
  })

  it('список: готовые треки и плейлисты с подписанными адресами, без служебных полей', async () => {
    const t = await seed({ cover: true, tgFileId: 'SECRET-FILE' })
    await db.insert(tracks).values({ title: 'не готов', size: 1, mime: 'audio/mpeg' })
    await music.createPlaylist('Дорога')
    const res = await listRoute.GET(request('/api/tma/music'))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    const text = await res.text()
    expect(text).not.toContain('SECRET-FILE')
    const body = JSON.parse(text)
    expect(body.tracks).toHaveLength(1)
    expect(body.tracks[0]).toMatchObject({ id: t.id, title: 'Песня' })
    expect(body.tracks[0].url).toMatch(new RegExp(`^/api/tma/music/${t.id}/stream\\?exp=\\d+&sig=[\\w-]+$`))
    expect(body.tracks[0].coverUrl).toContain(`/api/tma/music/${t.id}/cover?exp=`)
    const exp = Number(new URL(body.tracks[0].url, 'http://x').searchParams.get('exp'))
    expect(exp - Date.now() / 1000).toBeGreaterThan(6 * 3600 - 60)
    expect(exp - Date.now() / 1000).toBeLessThanOrEqual(6 * 3600)
    expect(body.playlists).toMatchObject([{ name: 'Дорога', trackIds: [] }])
  })

  it('при s3 адрес звука это presignGet на 6 часов', async () => {
    await seed()
    const presignGet = vi.fn(async () => 'https://bucket.example/signed')
    harness.storage = { ...getStorage(), driver: 's3', presignGet }
    const body = await (await listRoute.GET(request('/api/tma/music'))).json()
    expect(body.tracks[0].url).toBe('https://bucket.example/signed')
    expect(presignGet).toHaveBeenCalledWith(expect.stringContaining('private/music/'), { expires: 6 * 3600, contentType: 'audio/mpeg' })
  })

  it('звук по подписи без заголовка, с Range', async () => {
    const t = await seed()
    const url = mediaUrl('stream', t.id)
    const full = await streamRoute.GET(request(url, null), params(t.id))
    expect(full.status).toBe(200)
    expect(Buffer.from(await full.arrayBuffer())).toEqual(MP3)
    const part = await streamRoute.GET(request(url, null, { headers: { range: 'bytes=0-2' } }), params(t.id))
    expect(part.status).toBe(206)
    expect(await part.text()).toBe('ID3')
  })

  it('чужая, чужого назначения, просроченная и отсутствующая подпись: 403', async () => {
    const a = await seed()
    const b = await seed()
    const good = new URL(mediaUrl('stream', a.id), 'http://localhost')
    const bad = [
      `/api/tma/music/${a.id}/stream`,
      `/api/tma/music/${a.id}/stream${good.search.replace(/sig=.{4}/, 'sig=AAAA')}`,
      `/api/tma/music/${a.id}/stream?exp=${Number(good.searchParams.get('exp')) + 60}&sig=${good.searchParams.get('sig')}`,
      `/api/tma/music/${a.id}/stream${new URL(mediaUrl('cover', a.id), 'http://x').search}`,
      mediaUrl('stream', a.id, -1),
    ]
    for (const url of bad) expect((await streamRoute.GET(request(url, null), params(a.id))).status, url).toBe(403)
    expect((await streamRoute.GET(request(`/api/tma/music/${b.id}/stream${good.search}`, null), params(b.id))).status).toBe(403)
    expect((await coverRoute.GET(request(`/api/tma/music/${a.id}/cover${good.search}`, null), params(a.id))).status).toBe(403)
    expect(verifyMedia('stream', a.id, good.searchParams.get('exp'), good.searchParams.get('sig'))).toBe(true)
  })

  it('обложка по подписи', async () => {
    const t = await seed({ cover: true })
    await getStorage().put(`private/music/${t.id}/cover.webp`, Buffer.from('webp'), 'image/webp')
    const res = await coverRoute.GET(request(mediaUrl('cover', t.id), null), params(t.id))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
  })

  it('волна: байты или 404', async () => {
    const wave = encodeWave(analyzeWave(new Float32Array(22050), 22050))
    const t = await seed({ wave: Buffer.from(wave) })
    const empty = await seed()
    const res = await waveRoute.GET(request(`/api/tma/music/${t.id}/wave`), params(t.id))
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(wave)
    expect((await waveRoute.GET(request(`/api/tma/music/${empty.id}/wave`), params(empty.id))).status).toBe(404)
    expect((await waveRoute.GET(request('/api/tma/music/x/wave'), params('x'))).status).toBe(404)
  })

  it('отправка: 200, 404, 413, 429', async () => {
    const t = await seed({ tgFileId: 'OLD' })
    const post = (id: string) => sendRoute.POST(request(`/api/tma/music/${id}/send`, auth(), { method: 'POST' }), params(id))
    const ok = await post(t.id)
    expect(ok.status).toBe(200)
    expect(sends()[0].payload.chat_id).toBe(42)
    expect((await post(crypto.randomUUID())).status).toBe(404)
    await db.update(tracks).set({ size: 60 * 1024 * 1024, tgFileId: null }).where(eq(tracks.id, t.id))
    expect((await post(t.id)).status).toBe(413)
    await db.update(tracks).set({ size: MP3.length, tgFileId: 'OLD' }).where(eq(tracks.id, t.id))
    for (let i = 0; i < 10; i++) await post(t.id)
    expect((await post(t.id)).status).toBe(429)
  })
})
