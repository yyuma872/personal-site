import type { Metadata } from 'next'
import { DashboardView } from '@/components/dashboard/DashboardView'
import { almatyDay, CLICKS_TZ } from '@/lib/dashboard/clicks'
import { getBotStatus } from '@/server/bot/status'
import { getClicks } from '@/server/clicks'
import { getLayout } from '@/server/dashboard'
import { listDocuments } from '@/server/documents'
import { recentPages } from '@/server/kb'
import { requireOwnerPage } from '@/server/guard'

export const metadata: Metadata = { title: 'Главная' }

function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: CLICKS_TZ, hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (h < 5) return { lead: 'Доброй', word: 'ночи' }
  if (h < 12) return { lead: 'Доброе', word: 'утро' }
  if (h < 18) return { lead: 'Добрый', word: 'день' }
  return { lead: 'Добрый', word: 'вечер' }
}

export default async function DashboardPage() {
  await requireOwnerPage()
  const now = new Date()
  const [initial, clicks, docs, recent, bot] = await Promise.all([getLayout(), getClicks(now), listDocuments(), recentPages(5), getBotStatus(now)])
  const notes = recent.map((p) => ({ id: p.id, title: p.title, icon: p.icon, updatedAt: p.updatedAt.toISOString() }))
  const dateLabel = new Date(`${almatyDay(now)}T00:00:00Z`).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  return <DashboardView initial={initial} clicks={clicks} docs={docs.slice(0, 4)} notes={notes} bot={bot} dateLabel={dateLabel} greeting={greeting(now)} />
}
