import { serveCover } from '@/server/music-cover'
import { signedTrack } from '@/server/music-tma'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const track = await signedTrack(request, 'cover', (await params).id)
  return track instanceof Response ? track : serveCover(track)
}
