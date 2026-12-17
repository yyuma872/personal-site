import { z } from 'zod'
import { addInboxNote } from '@/server/bot/inbox'
import { tmaError, tmaGuarded } from '@/server/tma-route'

const body = z.object({ text: z.string().trim().min(1).max(4000), tag: z.enum(['идея', 'клиент', 'сделать']).optional() })

export function POST(request: Request) {
  return tmaGuarded(request, async () => {
    const parsed = body.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return tmaError(400, 'bad_request')
    const { text, tag } = parsed.data
    await addInboxNote(tag ? `#${tag} ${text}` : text)
    return Response.json({ ok: true })
  })
}
