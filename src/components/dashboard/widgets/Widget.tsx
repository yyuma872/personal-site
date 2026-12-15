'use client'

import type { ClicksData } from '@/lib/dashboard/clicks'
import type { DocItem } from '@/lib/documents'
import { WIDGETS, type WidgetId } from '@/lib/dashboard/layout'
import { BotStatus } from './BotStatus'
import { OrderClicks } from './OrderClicks'
import { QuickUpload } from './QuickUpload'
import { RecentDocs } from './RecentDocs'
import { RecentNotes, type NoteItem } from './RecentNotes'

export function Widget({ id, clicks, docs, notes }: { id: WidgetId; clicks: ClicksData; docs: DocItem[]; notes: NoteItem[] }) {
  return (
    <section className={`widget w-${WIDGETS[id].size}`} data-widget={id}>
      {id === 'orderClicks' && <OrderClicks data={clicks} />}
      {id === 'botStatus' && <BotStatus />}
      {id === 'quickUpload' && <QuickUpload />}
      {id === 'recentDocs' && <RecentDocs docs={docs} />}
      {id === 'recentNotes' && <RecentNotes notes={notes} />}
    </section>
  )
}
