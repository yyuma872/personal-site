import type { Track } from '@/lib/music/types'
import type { PlayerSource } from '@/components/player/engine'
import type { SendTrack } from '@/components/player/PlayerProvider'
import { getWebApp, SESSION_EXPIRED } from './webapp'

// Mini App: звук и обложки по временным адресам из списка (audio и img не умеют слать Authorization),
// волна и отправка с initData в заголовке.
export type TmaTrack = Track & { url: string; coverUrl: string | null }

const headers = () => ({ Authorization: `tma ${getWebApp()?.initData ?? ''}` })

export const tmaSource: PlayerSource = {
  audioUrl: (t) => (t as TmaTrack).url,
  coverUrl: (t) => (t as TmaTrack).coverUrl,
  async loadWave(id) {
    const res = await fetch(`/api/tma/music/${id}/wave`, { headers: headers() })
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null
  },
}

export const sendToChat: SendTrack = async (id) => {
  const res = await fetch(`/api/tma/music/${id}/send`, { method: 'POST', headers: headers() })
  if (res.ok) return { ok: true }
  if (res.status === 401) return { ok: false, error: SESSION_EXPIRED }
  if (res.status === 403) return { ok: false, error: 'Нет доступа' }
  const body = (await res.json().catch(() => null)) as { error?: string } | null
  return { ok: false, error: body?.error ?? (res.status === 429 ? 'Слишком часто. Подождите минуту.' : 'Не получилось, попробуйте ещё раз') }
}
