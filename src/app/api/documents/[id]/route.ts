import { contentDisposition, isUuid } from '@/server/docs/file'
import { readDocument } from '@/server/docs/store'
import { ownerErrorResponse, requireOwner } from '@/server/guard'

// Расшифрованный файл только владельцу. inline для предпросмотра, ?download=1 — скачивание.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const { id } = await params
  if (!isUuid(id)) return new Response(null, { status: 404 })
  let doc: Awaited<ReturnType<typeof readDocument>>
  try {
    doc = await readDocument(id)
  } catch {
    // Подмена или порча шифртекста: подробности наружу не отдаём.
    return new Response(null, { status: 500 })
  }
  if (!doc) return new Response(null, { status: 404 })
  const download = new URL(request.url).searchParams.get('download') === '1'
  const headers = new Headers({
    'Content-Type': doc.mime,
    'Content-Length': String(doc.body.length),
    'Content-Disposition': contentDisposition(doc.name, download),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  })
  if (!download) headers.set('Content-Security-Policy', 'sandbox')
  return new Response(new Uint8Array(doc.body), { headers })
}
