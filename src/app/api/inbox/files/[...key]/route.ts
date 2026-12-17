import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { parseInboxFile } from '@/server/inbox-file'
import { getStorage } from '@/server/storage'

// Файлы «Входящих» отдаются только владельцу кабинета и только вложением: браузер не открывает их как страницу.
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const key = parseInboxFile((await params).key)
  if (!key) return new Response(null, { status: 404 })
  let body: Buffer
  try {
    body = await getStorage().get(key)
  } catch {
    return new Response(null, { status: 404 })
  }
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${key.split('/').pop()}"`,
      'Content-Length': String(body.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
