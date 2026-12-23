import { rm } from 'node:fs/promises'
import path from 'node:path'
import { S3Client } from '@aws-sdk/client-s3'
import { eq, sql } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { playlists, playlistTracks, tracks } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'
import { analyzeWave, encodeWave } from '@/lib/music/wave'
import type { Storage } from '@/server/storage/types'

const CRON = vi.hoisted(() => {
  process.env.CRON_SECRET = 'cron-secret-for-tests'
  return process.env.CRON_SECRET
})
const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))
// null: настоящий fs-драйвер из окружения. Для s3 подставляется адаптер с мок-клиентом, сети нет.
const override = vi.hoisted(() => ({ storage: null as Storage | null }))
vi.mock('@/server/storage', async (orig) => {
  const real = await orig<typeof import('@/server/storage')>()
  return { ...real, getStorage: () => override.storage ?? real.getStorage() }
})

const music = await import('@/server/music')
const { cleanupUploads } = await import('@/server/music-store')
const { getStorage, s3ClientConfig } = await import('@/server/storage')
const { createS3Storage } = await import('@/server/storage/s3')
const stream = await import('@/app/api/music/[id]/stream/route')
const cover = await import('@/app/api/music/[id]/cover/route')
const upload = await import('@/app/api/music/[id]/upload/route')

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
afterAll(async () => {
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})
beforeEach(async () => {
  guard.fail = null
  override.storage = null
  await db.delete(playlists)
  await db.delete(tracks)
  await rm(ROOT, { recursive: true, force: true })
})

const NOPE = '00000000-0000-4000-8000-000000000000'
const WAV = Buffer.concat([Buffer.from('RIFF\x24\x08\x00\x00WAVEfmt ', 'latin1'), Buffer.from(Array.from({ length: 2000 }, (_, i) => i % 251))])
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const meta = (over: Record<string, unknown> = {}) => ({ title: 'Песня', artist: 'Автор', album: '', duration: 12.5, ...over })
const audioKey = (id: string) => `private/music/${id}/audio`

async function start(over: Record<string, unknown> = {}) {
  const res = await music.startUpload({ name: 'a.wav', size: WAV.length, mime: 'audio/wav', ...over })
  if (!res.ok) throw new Error(res.error)
  return res
}
const put = (id: string, body: Buffer, headers: Record<string, string> = {}) =>
  upload.PUT(
    new Request(`http://localhost:3000/api/music/${id}/upload`, {
      method: 'PUT',
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'audio/wav', 'content-length': String(body.length), ...headers },
      body: new Uint8Array(body),
    }),
    ctx(id),
  )
async function ready(over: Record<string, unknown> = {}) {
  const { id } = await start()
  expect((await put(id, WAV)).status).toBe(204)
  const res = await music.finishUpload(id, meta(over))
  if (!res.ok) throw new Error(res.error)
  return res.track
}
const get = (id: string, range?: string) =>
  stream.GET(new Request(`http://localhost:3000/api/music/${id}/stream`, { headers: range ? { range } : {} }), ctx(id))
const rows = () => db.select().from(tracks)
const files = () => getStorage().list('private/music/')

describe('охрана', () => {
  it('без владельца не отвечает ни один action и маршрут', async () => {
    const t = await ready()
    guard.fail = 401
    const calls = [
      () => music.listTracks(), () => music.startUpload({ name: 'a.wav', size: 1, mime: '' }), () => music.finishUpload(t.id, meta()),
      () => music.setCover(new FormData()), () => music.setWave(t.id, new Uint8Array()), () => music.getWave(t.id),
      () => music.updateTrack(t.id, meta()), () => music.setLiked(t.id, true), () => music.deleteTrack(t.id), () => music.musicUsage(),
      () => music.listPlaylists(), () => music.createPlaylist('x'), () => music.renamePlaylist(NOPE, 'x'), () => music.deletePlaylist(NOPE),
      () => music.reorderPlaylists([]), () => music.addToPlaylist(NOPE, t.id), () => music.removeFromPlaylist(NOPE, t.id),
      () => music.reorderPlaylist(NOPE, []),
    ]
    for (const call of calls) await expect(call()).rejects.toThrow(OwnerError)
    for (const res of [await get(t.id), await cover.GET(new Request('http://x'), ctx(t.id)), await put(t.id, WAV)]) expect(res.status).toBe(401)
    expect(await rows()).toHaveLength(1)
  })
})

describe('загрузка', () => {
  it('startUpload создаёт pending и даёт адрес своего маршрута при fs', async () => {
    const res = await start({ name: 'Кино - Пачка.wav', mime: '' })
    expect(res.upload).toEqual({ url: `/api/music/${res.id}/upload`, method: 'PUT', headers: { 'Content-Type': 'audio/wav' } })
    expect(await rows()).toMatchObject([{ id: res.id, status: 'pending', source: 'web', size: WAV.length, mime: 'audio/wav', title: 'Кино - Пачка' }])
    expect(await music.listTracks()).toEqual([])
    expect((await get(res.id)).status).toBe(404)
  })

  it('отклоняет чужой тип, пустой и слишком большой файл значением', async () => {
    for (const bad of [{ name: 'a.exe' }, { mime: 'text/html' }, { size: 0 }, { size: 100 * 1024 * 1024 + 1 }, { size: 1.5 }, { name: '' }]) {
      expect(await music.startUpload({ name: 'a.wav', size: 10, mime: 'audio/wav', ...bad })).toMatchObject({ ok: false })
    }
    expect(await music.startUpload(null)).toMatchObject({ ok: false })
    expect(await rows()).toEqual([])
  })

  it('PUT: чужой сайт, другой тип, другой размер и чужой id не проходят', async () => {
    const { id } = await start()
    expect((await put(id, WAV, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await put(id, WAV, { 'content-type': 'audio/mpeg' })).status).toBe(415)
    expect((await put(id, WAV.subarray(1))).status).toBe(400)
    // Content-Length совпадает с заявленным, а тело другое.
    expect((await put(id, Buffer.concat([WAV, WAV]), { 'content-length': String(WAV.length) })).status).toBe(400)
    expect((await put(NOPE, WAV)).status).toBe(404)
    expect((await put('../x', WAV)).status).toBe(404)
    expect(await files()).toEqual([])
  })

  it('PUT не переписывает уже принятый трек', async () => {
    const t = await ready()
    expect((await put(t.id, Buffer.alloc(WAV.length))).status).toBe(404)
    expect((await getStorage().get(audioKey(t.id))).equals(WAV)).toBe(true)
  })

  it('finishUpload делает трек готовым; повтор отвечает тем же', async () => {
    const t = await ready({ title: '  Имя  ', album: 'Альбом' })
    expect(t).toMatchObject({ title: 'Имя', artist: 'Автор', album: 'Альбом', duration: 12.5, liked: false, cover: false, hasWave: false, source: 'web' })
    expect(Object.keys(t)).not.toContain('wave')
    expect(await music.finishUpload(t.id, meta())).toMatchObject({ ok: true, track: { id: t.id, title: 'Имя' } })
    expect(await music.listTracks()).toEqual([t])
  })

  it('finishUpload отклоняет неверные поля, файл при этом остаётся', async () => {
    const { id } = await start()
    await put(id, WAV)
    for (const bad of [{ title: '' }, { duration: -1 }, { duration: Infinity }, { artist: 'a'.repeat(201) }]) {
      expect(await music.finishUpload(id, meta(bad))).toMatchObject({ ok: false })
    }
    expect(await files()).toEqual([audioKey(id)])
    expect(await music.finishUpload(id, meta())).toMatchObject({ ok: true })
  })

  it.each([
    ['файл не дошёл', null],
    ['другой размер', Buffer.from('RIFF\x00\x00\x00\x00WAVE')],
    ['не тот формат', Buffer.alloc(WAV.length, '<')],
  ])('%s: файл и запись удаляются', async (_, body) => {
    const { id } = await start()
    if (body) await getStorage().put(audioKey(id), body, 'audio/wav')
    expect(await music.finishUpload(id, meta())).toMatchObject({ ok: false })
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
  })

  it('сбой хранилища в finish ничего не удаляет', async () => {
    const { id } = await start()
    await put(id, WAV)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const head = vi.spyOn(getStorage(), 'head').mockRejectedValueOnce(new Error('s3 down'))
    try {
      expect(await music.finishUpload(id, meta())).toMatchObject({ ok: false })
    } finally {
      head.mockRestore()
      log.mockRestore()
    }
    expect(await rows()).toHaveLength(1)
    expect(await files()).toHaveLength(1)
  })

  it('удаление во время загрузки и во время finish не оставляет файлов', async () => {
    const a = await start()
    await music.deleteTrack(a.id)
    expect((await put(a.id, WAV)).status).toBe(404)
    // s3: PUT по подписанному адресу прошёл уже после удаления.
    await getStorage().put(audioKey(a.id), WAV, 'audio/wav')
    expect(await music.finishUpload(a.id, meta())).toMatchObject({ ok: false })
    expect(await files()).toEqual([])

    const b = await start()
    await put(b.id, WAV)
    const real = getStorage().getRange.bind(getStorage())
    const spy = vi.spyOn(getStorage(), 'getRange').mockImplementationOnce(async (...args) => {
      const bytes = await real(...args)
      await music.deleteTrack(b.id)
      return bytes
    })
    try {
      expect(await music.finishUpload(b.id, meta())).toMatchObject({ ok: false })
    } finally {
      spy.mockRestore()
    }
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
  })

  it('cleanupUploads убирает только незавершённые старше суток', async () => {
    const done = await ready()
    const old = await start()
    await put(old.id, WAV)
    const fresh = await start()
    await put(fresh.id, WAV)
    await db.update(tracks).set({ createdAt: sql`now() - interval '25 hours'` }).where(sql`${tracks.id} in (${old.id}, ${done.id})`)
    expect(await cleanupUploads()).toBe(1)
    expect((await rows()).map((r) => r.id).sort()).toEqual([done.id, fresh.id].sort())
    expect((await files()).sort()).toEqual([audioKey(done.id), audioKey(fresh.id)].sort())
  })
})

describe('daily cron', () => {
  it('убирает старые незавершённые загрузки', async () => {
    const cron = await import('@/app/api/cron/daily/route')
    const { id } = await start()
    await put(id, WAV)
    await db.update(tracks).set({ createdAt: sql`now() - interval '25 hours'` })
    const res = await cron.GET(new Request('http://localhost/api/cron/daily', { headers: { authorization: `Bearer ${CRON}` } }))
    expect(await res.json()).toMatchObject({ ok: true, uploads: 1 })
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
  })
})

describe('воспроизведение (fs)', () => {
  it('весь файл и куски по Range', async () => {
    const t = await ready()
    const full = await get(t.id)
    expect(full.status).toBe(200)
    expect(Object.fromEntries(full.headers)).toMatchObject({
      'content-type': 'audio/wav', 'content-length': String(WAV.length), 'accept-ranges': 'bytes',
      'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
    })
    expect(Buffer.from(await full.arrayBuffer()).equals(WAV)).toBe(true)
    const part = await get(t.id, 'bytes=100-199')
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe(`bytes 100-199/${WAV.length}`)
    expect(part.headers.get('content-length')).toBe('100')
    expect(Buffer.from(await part.arrayBuffer()).equals(WAV.subarray(100, 200))).toBe(true)
    const bad = await get(t.id, `bytes=${WAV.length}-`)
    expect(bad.status).toBe(416)
    expect(bad.headers.get('content-range')).toBe(`bytes */${WAV.length}`)
  })

  it('HEAD без тела; нет трека или файла: 404', async () => {
    const t = await ready()
    const head = await stream.HEAD(new Request('http://x'), ctx(t.id))
    expect([head.status, head.headers.get('content-length'), head.body]).toEqual([200, String(WAV.length), null])
    expect((await get(NOPE)).status).toBe(404)
    expect((await get('..%2f')).status).toBe(404)
    await getStorage().delete(audioKey(t.id))
    expect((await get(t.id)).status).toBe(404)
  })
})

describe('s3', () => {
  const fake = () => {
    const client = new S3Client(s3ClientConfig({
      STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://acc.r2.test', S3_REGION: 'auto', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'AK', S3_SECRET_ACCESS_KEY: 'SK',
    } as Parameters<typeof s3ClientConfig>[0]))
    return createS3Storage({ client, bucket: 'b' })
  }

  it('загрузка и воспроизведение идут по подписанным адресам, в логи они не попадают', async () => {
    const t = await ready()
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    override.storage = fake()
    try {
      const up = await start()
      expect(up.upload.url).toMatch(new RegExp(`^https://acc\\.r2\\.test/b/private/music/${up.id}/audio\\?.*X-Amz-Signature=`))
      const res = await get(t.id, 'bytes=0-1')
      expect(res.status).toBe(302)
      expect(res.headers.get('cache-control')).toBe('private, no-store')
      const url = new URL(res.headers.get('location')!)
      expect(url.searchParams.get('X-Amz-Expires')).toBe('21600')
      expect(url.searchParams.get('response-content-type')).toBe('audio/wav')
      expect((await put(up.id, WAV)).status).toBe(404)
      expect(logs.flatMap((s) => s.mock.calls).join(' ')).not.toContain('X-Amz')
    } finally {
      logs.forEach((s) => s.mockRestore())
    }
    expect(JSON.stringify(await rows())).not.toContain('X-Amz')
  })
})

const image = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#c33' } }).png().toBuffer()
const coverForm = (id: string, bytes: Buffer) => {
  const f = new FormData()
  f.set('id', id)
  f.set('file', new File([new Uint8Array(bytes)], 'c.png', { type: 'image/png' }))
  return f
}

describe('обложка и волна', () => {
  it('setCover перекодирует в квадрат 800 webp, маршрут отдаёт с private кэшем', async () => {
    const t = await ready()
    expect((await cover.GET(new Request('http://x'), ctx(t.id))).status).toBe(404)
    expect(await music.setCover(coverForm(t.id, image))).toMatchObject({ ok: true, track: { cover: true } })
    const res = await cover.GET(new Request('http://x'), ctx(t.id))
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toMatch(/^private, max-age=/)
    const info = await sharp(Buffer.from(await res.arrayBuffer())).metadata()
    expect([info.format, info.width, info.height]).toEqual(['webp', 800, 800])
  })

  it('setCover отклоняет не картинку, большой файл и чужой id', async () => {
    const t = await ready()
    const fakePng = Buffer.concat([image.subarray(0, 8), Buffer.from('<html>')])
    for (const form of [coverForm(t.id, Buffer.from('<svg/>')), coverForm(t.id, fakePng), coverForm(t.id, Buffer.alloc(4 * 1024 * 1024 + 1)), coverForm(NOPE, image), new FormData()]) {
      expect(await music.setCover(form)).toMatchObject({ ok: false })
    }
    expect(await files()).toEqual([audioKey(t.id)])
  })

  it('setWave и getWave: байты те же, мусор отклоняется', async () => {
    const t = await ready()
    expect(await music.getWave(t.id)).toBeNull()
    const wave = encodeWave(analyzeWave(Float32Array.from({ length: 8000 }, (_, i) => Math.sin(i / 9)), 8000))
    expect(await music.setWave(t.id, wave)).toEqual({ ok: true })
    expect(await music.getWave(t.id)).toEqual(wave)
    expect((await music.listTracks())[0].hasWave).toBe(true)
    for (const bad of [new Uint8Array(10), new Uint8Array(300 * 1024), 'x']) expect(await music.setWave(t.id, bad)).toMatchObject({ ok: false })
    expect(await music.setWave(NOPE, wave)).toMatchObject({ ok: false })
    expect(await music.getWave('x')).toBeNull()
  })
})

describe('треки', () => {
  it('изменение, избранное, занятое место', async () => {
    const t = await ready()
    expect(await music.updateTrack(t.id, { title: 'Новое', artist: '', album: 'А' })).toMatchObject({ ok: true, track: { title: 'Новое', artist: '', album: 'А' } })
    expect(await music.updateTrack(t.id, { title: ' ', artist: '', album: '' })).toMatchObject({ ok: false })
    expect(await music.updateTrack(NOPE, meta())).toMatchObject({ ok: false })
    expect(await music.setLiked(t.id, true)).toEqual({ ok: true })
    expect((await music.listTracks())[0]).toMatchObject({ title: 'Новое', liked: true })
    expect(await music.setLiked(t.id, 'да')).toMatchObject({ ok: false })
    await start()
    expect(await music.musicUsage()).toEqual({ tracks: 1, bytes: WAV.length })
  })

  it('удаление: сначала файлы, потом запись; сбой хранилища оставляет запись', async () => {
    const t = await ready()
    await music.setCover(coverForm(t.id, image))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const del = vi.spyOn(getStorage(), 'delete').mockRejectedValueOnce(new Error('s3 down'))
    try {
      expect(await music.deleteTrack(t.id)).toMatchObject({ ok: false })
      expect(await rows()).toHaveLength(1)
    } finally {
      del.mockRestore()
      log.mockRestore()
    }
    expect(await music.deleteTrack(t.id)).toEqual({ ok: true })
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
    expect(await music.deleteTrack('../x')).toMatchObject({ ok: false })
  })
})

describe('плейлисты', () => {
  const create = async (name: string) => {
    const res = await music.createPlaylist(name)
    if (!res.ok) throw new Error(res.error)
    return res.playlist.id
  }
  const list = () => music.listPlaylists()

  it('создать, переименовать, порядок, удалить', async () => {
    const a = await create(' Утро ')
    const b = await create('Вечер')
    expect(await list()).toMatchObject([{ id: a, name: 'Утро', trackIds: [] }, { id: b, name: 'Вечер' }])
    expect(await music.renamePlaylist(a, 'Ночь')).toEqual({ ok: true })
    expect(await music.reorderPlaylists([b, a])).toEqual({ ok: true })
    expect((await list()).map((p) => p.name)).toEqual(['Вечер', 'Ночь'])
    for (const res of [await music.createPlaylist(''), await music.createPlaylist('a'.repeat(81)), await music.renamePlaylist(NOPE, 'x'), await music.reorderPlaylists([a]), await music.reorderPlaylists([a, a])]) {
      expect(res).toMatchObject({ ok: false })
    }
    expect(await music.deletePlaylist(a)).toEqual({ ok: true })
    expect((await list()).map((p) => p.id)).toEqual([b])
  })

  it('треки: добавить без дублей, порядок, убрать, каскад с обеих сторон', async () => {
    const p = await create('П')
    const x = await ready()
    const y = await ready()
    const pending = await start()
    expect(await music.addToPlaylist(p, x.id)).toEqual({ ok: true })
    expect(await music.addToPlaylist(p, y.id)).toEqual({ ok: true })
    expect(await music.addToPlaylist(p, x.id)).toEqual({ ok: true })
    for (const res of [await music.addToPlaylist(p, pending.id), await music.addToPlaylist(NOPE, x.id), await music.addToPlaylist(p, NOPE), await music.reorderPlaylist(p, [x.id])]) {
      expect(res).toMatchObject({ ok: false })
    }
    expect((await list())[0].trackIds).toEqual([x.id, y.id])
    expect(await music.reorderPlaylist(p, [y.id, x.id])).toEqual({ ok: true })
    expect((await list())[0].trackIds).toEqual([y.id, x.id])
    expect(await music.removeFromPlaylist(p, y.id)).toEqual({ ok: true })
    expect((await list())[0].trackIds).toEqual([x.id])
    await music.deleteTrack(x.id)
    expect((await list())[0].trackIds).toEqual([])
    await music.addToPlaylist(p, y.id)
    await music.deletePlaylist(p)
    expect(await db.select().from(playlistTracks)).toEqual([])
    expect(await db.select().from(tracks).where(eq(tracks.id, y.id))).toHaveLength(1)
  })
})
