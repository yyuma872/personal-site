import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { coverKey, findTrack } from '@/server/music-store'
import { getStorage } from '@/server/storage'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const track = await findTrack((await params).id)
  if (!track?.cover) return new Response(null, { status: 404 })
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
      // Адрес меняется вместе с обложкой (coverUrl).
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
