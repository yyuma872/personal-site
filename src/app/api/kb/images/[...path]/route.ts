import { imageIdOf, imageKey, parseImagePath } from '@/server/kb-image'
import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { getStorage } from '@/server/storage'

// Картинки базы знаний отдаются только владельцу. Путь строго pageId/uuid.webp: ничего другого до хранилища не доходит.
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const parsed = parseImagePath((await params).path)
  if (!parsed) return new Response(null, { status: 404 })
  let body: Buffer
  try {
    body = await getStorage().get(imageKey(parsed.pageId, imageIdOf(parsed.file)))
  } catch {
    return new Response(null, { status: 404 })
  }
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': 'image/webp',
      'Content-Length': String(body.length),
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
