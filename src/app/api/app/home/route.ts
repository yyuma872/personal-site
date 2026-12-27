import { appGuarded } from '@/server/app-route'
import { recentInbox } from '@/server/bot/inbox'
import { getBotStatus } from '@/server/bot/status'
import { getClicks } from '@/server/clicks'
import { listDocuments } from '@/server/documents'
import { listTree, recentPages } from '@/server/kb'
import { countNewLeads } from '@/server/leads'

export function GET(request: Request) {
  return appGuarded(request, async () => {
    const now = new Date()
    const [clicks, newLeads, docs, notes, tree, bot, inbox] = await Promise.all([
      getClicks(now), countNewLeads(), listDocuments(), recentPages(5), listTree(), getBotStatus(now), recentInbox(4),
    ])
    return { clicks, newLeads, docs: docs.slice(0, 4), docsTotal: docs.length, notes, notesTotal: tree.filter((n) => n.kind === 'page').length, bot, inbox }
  })
}
