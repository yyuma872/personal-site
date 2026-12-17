import { inArray, isNull, and } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/server/db/client'
import { notifications } from '@/server/db/schema'
import { tmaError, tmaGuarded } from '@/server/tma-route'

const body = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) })

export function POST(request: Request) {
  return tmaGuarded(request, async () => {
    const parsed = body.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return tmaError(400, 'bad_request')
    await getDb().update(notifications).set({ readAt: new Date() }).where(and(inArray(notifications.id, parsed.data.ids), isNull(notifications.readAt)))
    return Response.json({ ok: true })
  })
}
