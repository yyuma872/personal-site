import { z } from 'zod'
import { CATEGORIES, MAX_DOC_BYTES } from '@/lib/documents'
import { checkUpload, sanitizeName, UploadError } from '@/server/docs/file'
import { createDocument, listDocumentItems } from '@/server/docs/store'
import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { clientIp } from '@/server/client-ip'
import { createRateLimiter, isOwnRequest } from '@/server/track'

// Тело с запасом на границы multipart и поле category. Больше — 413, не дочитывая.
const MAX_BODY = MAX_DOC_BYTES + 64 * 1024
const limiter = createRateLimiter({ limit: 30, windowMs: 60_000 })

const error = (status: number, code: string) => Response.json({ error: code }, { status })

async function guarded(fn: () => Promise<Response>): Promise<Response> {
  try {
    await requireOwner()
    return await fn()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    if (e instanceof UploadError) return error(e.status, e.status === 413 ? 'too_large' : e.status === 415 ? 'unsupported_type' : 'bad_request')
    throw e
  }
}

export async function GET() {
  return guarded(async () => Response.json({ docs: await listDocumentItems() }))
}

// Читает тело потоком и обрывает, как только оно превысило лимит (Content-Length может не прийти).
async function readLimited(request: Request): Promise<Buffer> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY) throw new UploadError(413, 'too large')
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
      throw new UploadError(413, 'too large')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

const fields = z.object({ category: z.enum(CATEGORIES), file: z.instanceof(File) })

export async function POST(request: Request) {
  return guarded(async () => {
    if (!isOwnRequest(request.headers)) return error(403, 'forbidden')
    if (!limiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
    const body = await readLimited(request)
    const form = await new Response(new Uint8Array(body), { headers: { 'content-type': request.headers.get('content-type') ?? '' } })
      .formData()
      .catch(() => null)
    const parsed = fields.safeParse({ category: form?.get('category'), file: form?.get('file') })
    if (!parsed.success) return error(400, 'bad_request')
    const { file, category } = parsed.data
    if (file.size > MAX_DOC_BYTES) return error(413, 'too_large')
    const bytes = Buffer.from(await file.arrayBuffer())
    const mime = checkUpload({ name: file.name, type: file.type, bytes })
    const name = sanitizeName(file.name) || 'Документ'
    const doc = await createDocument({ name, category, mime, bytes })
    return Response.json({ doc }, { status: 201 })
  })
}
