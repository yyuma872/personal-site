import { MEDIA_TTL, mediaUrl } from '@/server/music-sign'
import { allPlaylists, readyTracks, trackKey } from '@/server/music-store'
import { getStorage } from '@/server/storage'
import { tmaGuarded } from '@/server/tma-route'

export const dynamic = 'force-dynamic'

// Список для Mini App. Адреса звука сразу на 6 часов: initData живёт час, а музыка играет дольше.
export function GET(request: Request) {
  return tmaGuarded(request, async () => {
    const storage = getStorage()
    const [tracks, playlists] = await Promise.all([readyTracks(), allPlaylists()])
    const items = await Promise.all(
      tracks.map(async (t) => ({
        ...t,
        url: (await storage.presignGet(trackKey(t.id), { expires: MEDIA_TTL, contentType: t.mime })) ?? mediaUrl('stream', t.id),
        coverUrl: t.cover ? mediaUrl('cover', t.id) : null,
      })),
    )
    return Response.json({ tracks: items, playlists }, { headers: { 'Cache-Control': 'private, no-store' } })
  })
}
