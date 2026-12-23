import 'server-only'
import { clientIp } from './client-ip'
import { verifyMedia, type Media } from './music-sign'
import { findTrack } from './music-store'
import { createRateLimiter } from './track'

// Маршруты по подписанному адресу: без initData, права дала подпись из списка. Лимит щедрый: обложки и куски звука.
export const mediaLimiter = createRateLimiter({ limit: 600, windowMs: 60_000 })

export async function signedTrack(request: Request, purpose: Media, id: string) {
  if (!mediaLimiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  const q = new URL(request.url).searchParams
  if (!verifyMedia(purpose, id, q.get('exp'), q.get('sig'))) return new Response(null, { status: 403 })
  const track = await findTrack(id)
  return track?.status === 'ready' ? track : new Response(null, { status: 404 })
}
