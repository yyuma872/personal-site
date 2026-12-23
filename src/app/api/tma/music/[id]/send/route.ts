import { sendTrack } from '@/server/music-send'
import { tmaError, tmaGuarded } from '@/server/tma-route'

export const maxDuration = 60 // файл до 50 МБ уходит в Telegram внутри запроса

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return tmaGuarded(request, async () => {
    const res = await sendTrack((await params).id)
    return res.ok ? Response.json({ ok: true }) : tmaError(res.status, res.error)
  })
}
