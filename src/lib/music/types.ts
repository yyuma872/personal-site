// Общее для кабинета и Mini App: типы и пределы. Без zod: модуль импортируют клиентские компоненты.

export const MAX_AUDIO_BYTES = 100 * 1024 * 1024
export const MAX_COVER_BYTES = 4 * 1024 * 1024
export const MAX_TEXT = 200
export const MAX_PLAYLIST_NAME = 80
export const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.mp4', '.flac', '.wav', '.ogg', '.opus', '.aac'] as const
export const AUDIO_ACCEPT = AUDIO_EXTENSIONS.join(',')

export type Track = {
  id: string
  title: string
  artist: string
  album: string
  duration: number // секунды
  size: number
  mime: string
  liked: boolean
  cover: boolean
  hasWave: boolean
  source: 'web' | 'bot'
  createdAt: Date
  updatedAt: Date
}

export type Playlist = { id: string; name: string; position: number; trackIds: string[] }

export const streamUrl = (id: string) => `/api/music/${id}/stream`
// v: после замены обложки браузер не берёт старую из кэша.
export const coverUrl = (track: Pick<Track, 'id' | 'updatedAt'>) => `/api/music/${track.id}/cover?v=${track.updatedAt.getTime()}`
