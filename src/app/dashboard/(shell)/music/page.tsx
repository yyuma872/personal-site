import type { Metadata } from 'next'
import { MusicView } from '@/components/dashboard/music/MusicView'
import { requireOwnerPage } from '@/server/guard'
import { listPlaylists } from '@/server/music'
import '@/styles/music.css'

export const metadata: Metadata = { title: 'Музыка' }

export default async function MusicPage() {
  await requireOwnerPage()
  return <MusicView playlists={await listPlaylists()} />
}
