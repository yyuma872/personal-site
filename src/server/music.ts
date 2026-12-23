'use server'

import { and, asc, count, desc, eq, sql, sum } from 'drizzle-orm'
import { z } from 'zod'
import { audioMime, sniffAudio, titleFromName } from '@/lib/music/files'
import { MAX_AUDIO_BYTES, MAX_COVER_BYTES, MAX_PLAYLIST_NAME, MAX_TEXT, type Playlist, type Track } from '@/lib/music/types'
import { decodeWave, MAX_WAVE_BYTES } from '@/lib/music/wave'
import { sniffImage } from '@/lib/works'
import { getDb } from './db/client'
import { playlists, playlistTracks, tracks } from './db/schema'
import { requireOwner } from './guard'
import { coverKey, findTrack, logStorageError, removeFiles, removeTrack, trackId, trackKey } from './music-store'
import { getStorage, type SignedRequest } from './storage'
import { toCoverWebp } from './works-image'

// Server actions музыки. Ошибки ввода возвращаются значением: текст исключения Next в production прячет.

type Fail = { ok: false; error: string }
type Ok = { ok: true } | Fail
const fail = (error: string): Fail => ({ ok: false, error })
const OK = { ok: true } as const
const BAD = 'Неверные данные.'
const NO_TRACK = 'Трек не найден.'
const NO_PLAYLIST = 'Плейлист не найден.'
const PUT_TTL = 3600

const trackColumns = {
  id: tracks.id, title: tracks.title, artist: tracks.artist, album: tracks.album, duration: tracks.duration,
  size: tracks.size, mime: tracks.mime, liked: tracks.liked, cover: tracks.cover, source: tracks.source,
  hasWave: sql<boolean>`${tracks.wave} is not null`, createdAt: tracks.createdAt, updatedAt: tracks.updatedAt,
}
const isReady = (id: string) => and(eq(tracks.id, id), eq(tracks.status, 'ready'))

async function readyTrack(id: string): Promise<Track | undefined> {
  const [row] = await getDb().select(trackColumns).from(tracks).where(isReady(id))
  return row
}

async function patchTrack(id: string, values: Partial<typeof tracks.$inferInsert>): Promise<Track | undefined> {
  const [row] = await getDb().update(tracks).set(values).where(isReady(id)).returning(trackColumns)
  return row
}

export async function listTracks(): Promise<Track[]> {
  await requireOwner()
  return getDb().select(trackColumns).from(tracks).where(eq(tracks.status, 'ready')).orderBy(desc(tracks.createdAt), asc(tracks.id))
}

export async function musicUsage(): Promise<{ tracks: number; bytes: number }> {
  await requireOwner()
  const [row] = await getDb().select({ tracks: count(), bytes: sum(tracks.size) }).from(tracks).where(eq(tracks.status, 'ready'))
  return { tracks: row.tracks, bytes: Number(row.bytes ?? 0) }
}

// ----- Загрузка -----

const startInput = z.object({
  name: z.string().min(1).max(500),
  size: z.number().int().min(1).max(MAX_AUDIO_BYTES),
  mime: z.string().max(100),
})

export async function startUpload(input: unknown): Promise<{ ok: true; id: string; upload: SignedRequest } | Fail> {
  await requireOwner()
  const parsed = startInput.safeParse(input)
  if (!parsed.success) return fail('Нужен аудиофайл до 100 МБ.')
  const { name, size } = parsed.data
  const mime = audioMime(name, parsed.data.mime)
  if (!mime) return fail('Подходят mp3, m4a, mp4, flac, wav, ogg, opus и aac.')
  const [{ id }] = await getDb().insert(tracks).values({ title: titleFromName(name), size, mime }).returning({ id: tracks.id })
  try {
    const signed = await getStorage().presignPut(trackKey(id), { contentType: mime, size, expires: PUT_TTL })
    return { ok: true, id, upload: signed ?? { url: `/api/music/${id}/upload`, method: 'PUT', headers: { 'Content-Type': mime } } }
  } catch (e) {
    logStorageError('адрес для загрузки не получен', e)
    await getDb().delete(tracks).where(eq(tracks.id, id))
    return fail('Хранилище не отвечает. Попробуйте ещё раз.')
  }
}

const title = z.string().trim().min(1).max(MAX_TEXT)
const optionalText = z.string().trim().max(MAX_TEXT)
const names = z.object({ title, artist: optionalText, album: optionalText })
const finishInput = names.extend({ duration: z.number().min(0).max(86_400) })

// Что не так с загруженным файлом; null: всё в порядке.
async function uploadProblem(id: string, size: number, mime: string): Promise<string | null> {
  const head = await getStorage().head(trackKey(id))
  if (!head) return 'Файл не дошёл до хранилища. Загрузите его ещё раз.'
  if (head.size !== size) return 'Файл дошёл не целиком. Загрузите его ещё раз.'
  if (!sniffAudio(await getStorage().getRange(trackKey(id), 0, 11), mime)) return 'Содержимое файла не похоже на этот формат.'
  return null
}

export async function finishUpload(id: unknown, meta: unknown): Promise<{ ok: true; track: Track } | Fail> {
  await requireOwner()
  const wanted = trackId.safeParse(id)
  const fields = finishInput.safeParse(meta)
  if (!wanted.success || !fields.success) return fail('Проверьте название, исполнителя и альбом.')
  const tid = wanted.data
  try {
    const row = await findTrack(tid)
    if (row?.status === 'pending') {
      const problem = await uploadProblem(tid, row.size, row.mime)
      if (problem) {
        await removeTrack(tid)
        return fail(problem)
      }
      await getDb().update(tracks).set({ ...fields.data, status: 'ready' }).where(and(eq(tracks.id, tid), eq(tracks.status, 'pending')))
    }
    const track = await readyTrack(tid)
    if (track) return { ok: true, track }
    // Запись удалили, пока файл шёл в хранилище: файл не должен остаться без неё.
    await removeFiles(tid)
    return fail(NO_TRACK)
  } catch (e) {
    logStorageError('загрузка не принята', e)
    return fail('Хранилище не отвечает. Попробуйте ещё раз.')
  }
}

const coverInput = z.object({ id: trackId, file: z.instanceof(File) })

// FormData: id и file.
export async function setCover(form: FormData): Promise<{ ok: true; track: Track } | Fail> {
  await requireOwner()
  const parsed = coverInput.safeParse({ id: form.get('id'), file: form.get('file') })
  if (!parsed.success) return fail('Выберите картинку.')
  const { id, file } = parsed.data
  if (file.size > MAX_COVER_BYTES) return fail('Картинка больше 4 МБ.')
  const original = Buffer.from(await file.arrayBuffer())
  if (!sniffImage(original)) return fail('Нужен PNG, JPG или WebP.')
  let webp: Buffer
  try {
    webp = await toCoverWebp(original)
  } catch {
    return fail('Не удалось прочитать картинку.')
  }
  if (!(await readyTrack(id))) return fail(NO_TRACK)
  await getStorage().put(coverKey(id), webp, 'image/webp')
  const track = await patchTrack(id, { cover: true })
  if (track) return { ok: true, track }
  await getStorage().delete(coverKey(id))
  return fail(NO_TRACK)
}

// ----- Волна -----

const waveInput = z.instanceof(Uint8Array).refine((b) => b.length <= MAX_WAVE_BYTES && decodeWave(b) !== null)

export async function setWave(id: unknown, bytes: unknown): Promise<Ok> {
  await requireOwner()
  const tid = trackId.safeParse(id)
  const wave = waveInput.safeParse(bytes)
  if (!tid.success || !wave.success) return fail(BAD)
  return (await patchTrack(tid.data, { wave: Buffer.from(wave.data) })) ? OK : fail(NO_TRACK)
}

export async function getWave(id: unknown): Promise<Uint8Array | null> {
  await requireOwner()
  const tid = trackId.safeParse(id)
  if (!tid.success) return null
  const [row] = await getDb().select({ wave: tracks.wave }).from(tracks).where(isReady(tid.data))
  return row?.wave ? new Uint8Array(row.wave) : null
}

// ----- Треки -----

export async function updateTrack(id: unknown, input: unknown): Promise<{ ok: true; track: Track } | Fail> {
  await requireOwner()
  const tid = trackId.safeParse(id)
  const fields = names.safeParse(input)
  if (!tid.success || !fields.success) return fail('Проверьте название, исполнителя и альбом.')
  const track = await patchTrack(tid.data, fields.data)
  return track ? { ok: true, track } : fail(NO_TRACK)
}

export async function setLiked(id: unknown, liked: unknown): Promise<Ok> {
  await requireOwner()
  const tid = trackId.safeParse(id)
  const value = z.boolean().safeParse(liked)
  if (!tid.success || !value.success) return fail(BAD)
  return (await patchTrack(tid.data, { liked: value.data })) ? OK : fail(NO_TRACK)
}

export async function deleteTrack(id: unknown): Promise<Ok> {
  await requireOwner()
  const tid = trackId.safeParse(id)
  if (!tid.success) return fail(BAD)
  try {
    await removeTrack(tid.data)
  } catch (e) {
    logStorageError('трек не удалён', e)
    return fail('Не удалось удалить файл. Попробуйте ещё раз.')
  }
  return OK
}

// ----- Плейлисты -----

const playlistId = z.string().uuid()
const playlistName = z.string().trim().min(1).max(MAX_PLAYLIST_NAME)
const idList = z.array(z.string().uuid()).max(5000)
const playlistColumns = {
  id: playlists.id,
  name: playlists.name,
  position: playlists.position,
  // Имена колонок написаны явно: внутри подзапроса drizzle не добавляет имя таблицы.
  trackIds: sql<string[]>`array(select t.track_id::text from playlist_tracks t where t.playlist_id = playlists.id order by t.position, t.track_id)`,
}
const sameSet = (a: string[], b: string[]) => a.length === b.length && new Set(a).size === a.length && a.every((x) => b.includes(x))
const STALE = 'Список изменился. Обновите страницу.'

export async function listPlaylists(): Promise<Playlist[]> {
  await requireOwner()
  return getDb().select(playlistColumns).from(playlists).orderBy(asc(playlists.position), asc(playlists.createdAt))
}

export async function createPlaylist(name: unknown): Promise<{ ok: true; playlist: Playlist } | Fail> {
  await requireOwner()
  const parsed = playlistName.safeParse(name)
  if (!parsed.success) return fail('Название от 1 до 80 символов.')
  const [row] = await getDb()
    .insert(playlists)
    .values({ name: parsed.data, position: sql`(select coalesce(max(${playlists.position}) + 1, 0) from ${playlists})` })
    .returning({ id: playlists.id, name: playlists.name, position: playlists.position })
  return { ok: true, playlist: { ...row, trackIds: [] } }
}

export async function renamePlaylist(id: unknown, name: unknown): Promise<Ok> {
  await requireOwner()
  const pid = playlistId.safeParse(id)
  const parsed = playlistName.safeParse(name)
  if (!pid.success || !parsed.success) return fail('Название от 1 до 80 символов.')
  const rows = await getDb().update(playlists).set({ name: parsed.data }).where(eq(playlists.id, pid.data)).returning({ id: playlists.id })
  return rows.length ? OK : fail(NO_PLAYLIST)
}

export async function deletePlaylist(id: unknown): Promise<Ok> {
  await requireOwner()
  const pid = playlistId.safeParse(id)
  if (!pid.success) return fail(BAD)
  await getDb().delete(playlists).where(eq(playlists.id, pid.data))
  return OK
}

export async function reorderPlaylists(ids: unknown): Promise<Ok> {
  await requireOwner()
  const parsed = idList.safeParse(ids)
  if (!parsed.success) return fail(BAD)
  return getDb().transaction(async (tx) => {
    const current = (await tx.select({ id: playlists.id }).from(playlists).for('update')).map((r) => r.id)
    if (!sameSet(parsed.data, current)) return fail(STALE)
    for (const [position, id] of parsed.data.entries()) await tx.update(playlists).set({ position }).where(eq(playlists.id, id))
    return OK
  })
}

const inPlaylist = (pid: string, tid: string) => and(eq(playlistTracks.playlistId, pid), eq(playlistTracks.trackId, tid))

export async function addToPlaylist(playlist: unknown, track: unknown): Promise<Ok> {
  await requireOwner()
  const pid = playlistId.safeParse(playlist)
  const tid = trackId.safeParse(track)
  if (!pid.success || !tid.success) return fail(BAD)
  if (!(await readyTrack(tid.data))) return fail(NO_TRACK)
  return getDb().transaction(async (tx) => {
    // Блокировка плейлиста: два добавления разом не получат одну позицию.
    const [found] = await tx.select({ id: playlists.id }).from(playlists).where(eq(playlists.id, pid.data)).for('update')
    if (!found) return fail(NO_PLAYLIST)
    await tx
      .insert(playlistTracks)
      .values({
        playlistId: pid.data,
        trackId: tid.data,
        position: sql`(select coalesce(max(position) + 1, 0) from playlist_tracks where playlist_id = ${pid.data})`,
      })
      .onConflictDoNothing()
    return OK
  })
}

export async function removeFromPlaylist(playlist: unknown, track: unknown): Promise<Ok> {
  await requireOwner()
  const pid = playlistId.safeParse(playlist)
  const tid = trackId.safeParse(track)
  if (!pid.success || !tid.success) return fail(BAD)
  await getDb().delete(playlistTracks).where(inPlaylist(pid.data, tid.data))
  return OK
}

export async function reorderPlaylist(playlist: unknown, trackIds: unknown): Promise<Ok> {
  await requireOwner()
  const pid = playlistId.safeParse(playlist)
  const ids = idList.safeParse(trackIds)
  if (!pid.success || !ids.success) return fail(BAD)
  return getDb().transaction(async (tx) => {
    const current = (await tx.select({ id: playlistTracks.trackId }).from(playlistTracks).where(eq(playlistTracks.playlistId, pid.data)).for('update')).map((r) => r.id)
    if (!sameSet(ids.data, current)) return fail(STALE)
    for (const [position, tid] of ids.data.entries()) await tx.update(playlistTracks).set({ position }).where(inPlaylist(pid.data, tid))
    return OK
  })
}
