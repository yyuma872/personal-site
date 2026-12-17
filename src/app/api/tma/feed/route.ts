import { desc, lt } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/server/db/client'
import { notifications } from '@/server/db/schema'
import { tmaError, tmaGuarded } from '@/server/tma-route'

const MAX_LIMIT = 30
const query = z.object({
  cursor: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).optional(),
})

export function GET(request: Request) {
  return tmaGuarded(request, async () => {
    const sp = new URL(request.url).searchParams
    const parsed = query.safeParse({ cursor: sp.get('cursor') ?? undefined, limit: sp.get('limit') ?? undefined })
    if (!parsed.success) return tmaError(400, 'bad_request')
    const limit = Math.min(parsed.data.limit ?? MAX_LIMIT, MAX_LIMIT)
    const rows = await getDb()
      .select()
      .from(notifications)
      .where(parsed.data.cursor ? lt(notifications.createdAt, new Date(parsed.data.cursor)) : undefined)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit + 1)
    const page = rows.slice(0, limit)
    return Response.json({
      items: page.map((r) => ({ id: r.id, kind: r.kind, text: r.text, createdAt: r.createdAt.toISOString(), read: r.readAt !== null })),
      nextCursor: rows.length > limit ? page[page.length - 1].createdAt.toISOString() : null,
    })
  })
}
