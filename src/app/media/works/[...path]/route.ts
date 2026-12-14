import { mediaKeyFromPath, MEDIA_TYPES } from '@/lib/works'
import { getStorage } from '@/server/storage'

// Публичные обложки работ. Читаем только public/works/<id>/<файл>: ключ собирает mediaKeyFromPath и отбрасывает всё лишнее.
// Имена содержат uuid и не переиспользуются (новая загрузка = новое имя), поэтому кэш вечный.
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params
  const key = mediaKeyFromPath(path)
  if (!key) return new Response(null, { status: 404 })
  try {
    const body = await getStorage().get(key)
    return new Response(new Uint8Array(body), {
      headers: {
        'Content-Type': MEDIA_TYPES[key.split('.').pop()!],
        'Content-Length': String(body.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}
