import { clientIp } from '@/server/client-ip'
import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { findTrack, logStorageError, trackKey } from '@/server/music-store'
import { getStorage, isFsStorage } from '@/server/storage'
import { createRateLimiter, isOwnRequest } from '@/server/track'

// Приём файла, когда хранилище это диск (s3 принимает сам по подписанному адресу). Тело пишется потоком.
const limiter = createRateLimiter({ limit: 120, windowMs: 60_000 })
const status = (code: number) => new Response(null, { status: code })

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const storage = getStorage()
  if (!isFsStorage(storage)) return status(404)
  if (!isOwnRequest(request.headers)) return status(403)
  if (!limiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  const { id } = await params
  const track = await findTrack(id)
  if (track?.status !== 'pending') return status(404)
  if (request.headers.get('content-type') !== track.mime) return status(415)
  if (Number(request.headers.get('content-length')) !== track.size) return status(400)
  try {
    // Пока шла загрузка, запись могли удалить или уже принять.
    const result = await storage.write(trackKey(track.id), request.body, track.size, async () => (await findTrack(track.id))?.status === 'pending')
    return status(result === 'ok' ? 204 : result === 'size' ? 400 : 404)
  } catch (e) {
    logStorageError('загрузка оборвалась', e)
    return status(500)
  }
}
