import { z } from 'zod'
import { CATEGORIES, MAX_DOC_BYTES } from '@/lib/documents'
import { checkUpload, sanitizeName, UploadError } from '@/server/docs/file'
import { createDocument, listDocumentItems } from '@/server/docs/store'
import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { clientIp } from '@/server/client-ip'
import { readLimited } from '@/server/read-body'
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

const fields = z.object({ category: z.enum(CATEGORIES), file: z.instanceof(File) })

export async function POST(request: Request) {
  return guarded(async () => {
    if (!isOwnRequest(request.headers)) return error(403, 'forbidden')
    if (!limiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
    const body = await readLimited(request, MAX_BODY)
    if (!body) return error(413, 'too_large')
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
