import 'server-only'
import { coverKey } from './music-store'
import { getStorage } from './storage'

// Обложка из хранилища. Права проверяет вызывающий маршрут.
export async function serveCover(track: { id: string; cover: boolean }): Promise<Response> {
  if (!track.cover) return new Response(null, { status: 404 })
  let body: Buffer
  try {
    body = await getStorage().get(coverKey(track.id))
  } catch {
    return new Response(null, { status: 404 })
  }
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': 'image/webp',
      'Content-Length': String(body.length),
      // Адрес меняется вместе с обложкой (coverUrl) и с подписью.
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
