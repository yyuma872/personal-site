import { appGuarded } from '@/server/app-route'
import { listTree, searchPages } from '@/server/kb'

// Дерево страниц или, с ?q=, поиск. Текст страницы: /api/kb/[id]/markdown.
export const GET = (request: Request) =>
  appGuarded(request, async () => {
    const q = new URL(request.url).searchParams.get('q')
    return q ? { found: await searchPages(q) } : { pages: await listTree() }
  })
