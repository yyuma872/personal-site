'use client'

import type { ClicksData } from '@/lib/dashboard/clicks'
import { WIDGETS, type WidgetId } from '@/lib/dashboard/layout'
import { BotStatus } from './BotStatus'
import { OrderClicks } from './OrderClicks'
import { QuickUpload } from './QuickUpload'
import { RecentDocs } from './RecentDocs'
import { RecentNotes } from './RecentNotes'

export function Widget({ id, clicks }: { id: WidgetId; clicks: ClicksData }) {
  return (
    <section className={`widget w-${WIDGETS[id].size}`} data-widget={id}>
      {id === 'orderClicks' && <OrderClicks data={clicks} />}
      {id === 'botStatus' && <BotStatus />}
      {id === 'quickUpload' && <QuickUpload />}
      {id === 'recentDocs' && <RecentDocs />}
      {id === 'recentNotes' && <RecentNotes />}
    </section>
  )
}
