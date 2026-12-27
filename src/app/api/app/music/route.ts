import { appGuarded } from '@/server/app-route'
import { listPlaylists, listTracks } from '@/server/music'

// Сам звук: /api/music/[id]/stream.
export const GET = (request: Request) =>
  appGuarded(request, async () => {
    const [tracks, playlists] = await Promise.all([listTracks(), listPlaylists()])
    return { tracks, playlists }
  })
