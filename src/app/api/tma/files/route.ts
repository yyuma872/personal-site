import { z } from 'zod'
import { addInboxFile, addInboxPhoto } from '@/server/bot/inbox'
import { MAX_KB_IMAGE_BYTES, sniffImage } from '@/server/kb-image'
import { BodyTooLarge, readLimited, tmaError, tmaGuarded } from '@/server/tma-route'

const MAX_FILE = MAX_KB_IMAGE_BYTES // 4 МБ
const MAX_BODY = MAX_FILE + 64 * 1024 // граница multipart
const fields = z.object({ file: z.instanceof(File) })
const isPdf = (b: Buffer, f: File) => b.subarray(0, 5).toString('latin1') === '%PDF-' || f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

export function POST(request: Request) {
  return tmaGuarded(request, async () => {
    let raw: Buffer
    try {
      raw = await readLimited(request, MAX_BODY)
    } catch (e) {
      if (e instanceof BodyTooLarge) return tmaError(413, 'too_large')
      throw e
    }
    const form = await new Response(new Uint8Array(raw), { headers: { 'content-type': request.headers.get('content-type') ?? '' } })
      .formData()
      .catch(() => null)
    const parsed = fields.safeParse({ file: form?.get('file') })
    if (!parsed.success) return tmaError(400, 'bad_request')
    const { file } = parsed.data
    if (file.size > MAX_FILE) return tmaError(413, 'too_large')
    const bytes = Buffer.from(await file.arrayBuffer())
    if (isPdf(bytes, file)) return tmaError(415, 'Документы загружайте через кабинет')
    if (sniffImage(bytes)) {
      try {
        await addInboxPhoto(bytes)
      } catch {
        return tmaError(400, 'bad_image')
      }
    } else {
      await addInboxFile(bytes, file.name || 'файл')
    }
    return Response.json({ ok: true })
  })
}
