import { trackWave } from '@/server/music-store'
import { tmaGuarded } from '@/server/tma-route'

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return tmaGuarded(request, async () => {
    const wave = await trackWave((await params).id)
    if (!wave) return new Response(null, { status: 404 })
    return new Response(new Uint8Array(wave), { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store' } })
  })
}
