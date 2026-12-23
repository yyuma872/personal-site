import { serveTrack } from '@/server/music-stream'
import { signedTrack } from '@/server/music-tma'

type Context = { params: Promise<{ id: string }> }

async function handle(request: Request, { params }: Context, headOnly: boolean) {
  const track = await signedTrack(request, 'stream', (await params).id)
  return track instanceof Response ? track : serveTrack(request, track, headOnly)
}

export const GET = (request: Request, context: Context) => handle(request, context, false)
export const HEAD = (request: Request, context: Context) => handle(request, context, true)
