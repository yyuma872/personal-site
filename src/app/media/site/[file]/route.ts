import { faviconKey } from '@/lib/site-settings'
import { getStorage } from '@/server/storage'

// Публичный favicon лендинга. Читаем только public/site/<uuid>-<размер>.png.
// Новая загрузка = новый uuid, поэтому кэш вечный.
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const key = faviconKey((await params).file)
  if (!key) return new Response(null, { status: 404 })
  try {
    const body = await getStorage().get(key)
    return new Response(new Uint8Array(body), {
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': String(body.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}
