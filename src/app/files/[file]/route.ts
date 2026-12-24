import { getPublicResume } from '@/server/docs/store'

const FILE = 'resume-ru.pdf'

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  if (file !== FILE) return new Response(null, { status: 404 })
  const doc = await getPublicResume()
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
