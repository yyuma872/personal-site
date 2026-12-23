import { z } from 'zod'
import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { getPage } from '@/server/kb'
import { fileSlug } from '@/server/kb-text'

// Экспорт страницы в Markdown: только владелец. Картинки остаются ссылками /api/kb/images/..., сами файлы не вкладываются.
let editor: Promise<import('@blocknote/server-util').ServerBlockNoteEditor> | undefined
// Документ jsdom передаётся явно (по документации 0.58): глобальных window и document на сервере нет.
const serverEditor = () =>
  (editor ??= Promise.all([import('@blocknote/server-util'), import('@blocknote/server-util/dom')]).then(([m, dom]) => m.ServerBlockNoteEditor.create({}, dom.getDocument())))

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  const id = z.string().uuid().safeParse((await params).id)
  if (!id.success) return new Response(null, { status: 404 })
  const page = await getPage(id.data)
  if (!page) return new Response(null, { status: 404 })
  if (page.kind === 'secret') return new Response(null, { status: 403 })

  const body = await (await serverEditor()).blocksToMarkdownLossy(page.content as never)
  const text = `# ${page.title}\n\n${body}`.trimEnd() + '\n'
  const name = `${fileSlug(page.title)}.md`
  return new Response(text, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="page.md"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
