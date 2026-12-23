import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { serveCover } from '@/server/music-cover'
import { findTrack } from '@/server/music-store'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const track = await findTrack((await params).id)
  return track ? serveCover(track) : new Response(null, { status: 404 })
}
