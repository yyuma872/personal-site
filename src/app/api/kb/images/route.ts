import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { clientIp } from '@/server/client-ip'
import { getDb } from '@/server/db/client'
import { pages } from '@/server/db/schema'
import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { imageKey, imageUrl, MAX_KB_IMAGE_BYTES, sniffImage } from '@/server/kb-image'
import { getStorage } from '@/server/storage'
import { createRateLimiter, isOwnRequest } from '@/server/track'
import { toPublicWebp } from '@/server/works-image'

// Загрузка картинки в страницу базы знаний. Тело с запасом на границы multipart; больше — 413, не дочитывая.
const MAX_BODY = MAX_KB_IMAGE_BYTES + 64 * 1024
const limiter = createRateLimiter({ limit: 60, windowMs: 60_000 })
const fields = z.object({ pageId: z.string().uuid(), file: z.instanceof(File) })

const error = (status: number, code: string) => Response.json({ error: code }, { status })

async function readLimited(request: Request): Promise<Buffer | null> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return null
  if (!request.body) return Buffer.alloc(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BODY) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

export async function POST(request: Request) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  if (!isOwnRequest(request.headers)) return error(403, 'forbidden')
  if (!limiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  const body = await readLimited(request)
  if (!body) return error(413, 'too_large')
  const form = await new Response(new Uint8Array(body), { headers: { 'content-type': request.headers.get('content-type') ?? '' } })
    .formData()
    .catch(() => null)
  const parsed = fields.safeParse({ pageId: form?.get('pageId'), file: form?.get('file') })
  if (!parsed.success) return error(400, 'bad_request')
  const { pageId, file } = parsed.data
  if (file.size > MAX_KB_IMAGE_BYTES) return error(413, 'too_large')
  const bytes = Buffer.from(await file.arrayBuffer())
  if (!sniffImage(bytes)) return error(415, 'unsupported_type')
  const [page] = await getDb().select({ kind: pages.kind }).from(pages).where(eq(pages.id, pageId))
  if (!page) return error(404, 'not_found')
  // Картинки лежат в хранилище открыто.
  if (page.kind === 'secret') return error(403, 'secret_page')
  let webp: Buffer
  try {
    webp = await toPublicWebp(bytes)
  } catch {
    return error(415, 'unsupported_type')
  }
  const imageId = randomUUID()
  await getStorage().put(imageKey(pageId, imageId), webp, 'image/webp')
  return Response.json({ url: imageUrl(pageId, imageId) }, { status: 201 })
}
