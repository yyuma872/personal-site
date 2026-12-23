import { coverUrl, streamUrl } from '@/lib/music/types'
import type { PlayerSource } from '@/components/player/engine'
import { getWave, setWave } from '@/server/music'

// Кабинет: звук и обложки идут своими маршрутами с cookie владельца, волна — server actions.
export const dashboardSource: PlayerSource = {
  audioUrl: (t) => streamUrl(t.id),
  coverUrl: (t) => (t.cover ? coverUrl(t) : null),
  loadWave: getWave,
  saveWave: setWave,
}
