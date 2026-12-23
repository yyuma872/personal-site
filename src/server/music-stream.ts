import 'server-only'
import { trackKey } from './music-store'
import { parseRange } from './range'
import { getStorage, isFsStorage } from './storage'

// Отдача звука. Права проверяет вызывающий маршрут.
const URL_TTL = 6 * 3600
const NO_STORE = 'private, no-store'

export async function serveTrack(request: Request, track: { id: string; mime: string }, headOnly = false): Promise<Response> {
  const storage = getStorage()
  const key = trackKey(track.id)
  if (!isFsStorage(storage)) {
    const url = await storage.presignGet(key, { expires: URL_TTL, contentType: track.mime })
    return new Response(null, { status: 302, headers: { Location: url!, 'Cache-Control': NO_STORE } })
  }
  const file = await storage.head(key)
  if (!file) return new Response(null, { status: 404 })
  const range = parseRange(request.headers.get('range'), file.size)
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}`, 'Cache-Control': NO_STORE } })
  }
  const { start, end } = range ?? { start: 0, end: file.size - 1 }
  return new Response(headOnly ? null : await storage.stream(key, start, end), {
    status: range ? 206 : 200,
    headers: {
      'Content-Type': track.mime,
      'Content-Length': String(end - start + 1),
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${file.size}` } : {}),
      'Accept-Ranges': 'bytes',
      'Cache-Control': NO_STORE,
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
