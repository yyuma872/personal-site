import { getPublicResume } from '@/server/docs/store'

// App Router не умеет динамический сегмент внутри имени (resume-[locale].pdf), поэтому [file] и белый список.
const FILES = { 'resume-ru.pdf': 'ru', 'resume-en.pdf': 'en' } as const

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  if (!Object.hasOwn(FILES, file)) return new Response(null, { status: 404 })
  const doc = await getPublicResume(FILES[file as keyof typeof FILES])
  if (!doc) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(new Uint8Array(doc.body), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Length': String(doc.body.length),
      'Content-Disposition': `inline; filename="${file}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=300',
    },
  })
}
