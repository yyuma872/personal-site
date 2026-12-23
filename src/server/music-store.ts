import 'server-only'
import { and, asc, desc, eq, lt, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Playlist, Track } from '@/lib/music/types'
import { getDb } from './db/client'
import { playlists, tracks } from './db/schema'
import { getStorage } from './storage'

// БД и хранилище без проверки прав: вызывают actions владельца, маршруты и cron.

export const trackId = z.string().uuid()
export const trackKey = (id: string) => `private/music/${id}/audio`
export const coverKey = (id: string) => `private/music/${id}/cover.webp`

export async function findTrack(id: unknown) {
  const parsed = trackId.safeParse(id)
  if (!parsed.success) return null
  const [row] = await getDb()
    .select({ id: tracks.id, mime: tracks.mime, size: tracks.size, status: tracks.status, cover: tracks.cover })
    .from(tracks)
    .where(eq(tracks.id, parsed.data))
  return row ?? null
}

export const trackColumns = {
  id: tracks.id, title: tracks.title, artist: tracks.artist, album: tracks.album, duration: tracks.duration,
  size: tracks.size, mime: tracks.mime, cover: tracks.cover, source: tracks.source,
  hasWave: sql<boolean>`${tracks.wave} is not null`, createdAt: tracks.createdAt, updatedAt: tracks.updatedAt,
}

export const readyTracks = (): Promise<Track[]> =>
  getDb().select(trackColumns).from(tracks).where(eq(tracks.status, 'ready')).orderBy(desc(tracks.createdAt), asc(tracks.id))

export const playlistColumns = {
  id: playlists.id,
  name: playlists.name,
  position: playlists.position,
  // Имена колонок написаны явно: внутри подзапроса drizzle не добавляет имя таблицы.
  trackIds: sql<string[]>`array(select t.track_id::text from playlist_tracks t where t.playlist_id = playlists.id order by t.position, t.track_id)`,
}

export const allPlaylists = (): Promise<Playlist[]> => getDb().select(playlistColumns).from(playlists).orderBy(asc(playlists.position), asc(playlists.createdAt))

export async function trackWave(id: unknown): Promise<Uint8Array | null> {
  const parsed = trackId.safeParse(id)
  if (!parsed.success) return null
  const [row] = await getDb().select({ wave: tracks.wave }).from(tracks).where(and(eq(tracks.id, parsed.data), eq(tracks.status, 'ready')))
  return row?.wave ? new Uint8Array(row.wave) : null
}

export async function removeFiles(id: string): Promise<void> {
  await getStorage().delete(trackKey(id))
  await getStorage().delete(coverKey(id))
}

// Сначала файлы, потом запись: если хранилище не ответило, запись остаётся и удаление можно повторить.
export async function removeTrack(id: string): Promise<void> {
  await removeFiles(id)
  await getDb().delete(tracks).where(eq(tracks.id, id))
}

// Только имя и код ошибки: в тексте исключения SDK могут быть адреса.
export function logStorageError(what: string, e: unknown): void {
  const { name, code } = (e ?? {}) as { name?: string; code?: string }
  console.error(`music: ${what}`, name ?? '', code ?? '')
}

// Незавершённые загрузки старше суток.
export async function cleanupUploads(): Promise<number> {
  const stale = await getDb()
    .select({ id: tracks.id })
    .from(tracks)
    .where(and(eq(tracks.status, 'pending'), lt(tracks.createdAt, sql`now() - interval '1 day'`)))
  let removed = 0
  for (const { id } of stale) {
    try {
      await removeTrack(id)
      removed++
    } catch (e) {
      logStorageError('незавершённая загрузка не удалена', e)
    }
  }
  return removed
}
