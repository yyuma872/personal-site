import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { findTrack } from '@/server/music-store'
import { serveTrack } from '@/server/music-stream'

type Context = { params: Promise<{ id: string }> }

async function handle(request: Request, { params }: Context, headOnly: boolean) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const track = await findTrack((await params).id)
  if (track?.status !== 'ready') return new Response(null, { status: 404 })
  return serveTrack(request, track, headOnly)
}

export const GET = (request: Request, context: Context) => handle(request, context, false)
// Свой HEAD: иначе Next вызовет GET и оставит открытый поток.
export const HEAD = (request: Request, context: Context) => handle(request, context, true)
