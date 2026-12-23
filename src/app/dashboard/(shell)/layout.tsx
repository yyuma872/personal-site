import type { ReactNode } from 'react'
import { AppShell } from '@/components/dashboard/AppShell'
import { requireOwnerPage } from '@/server/guard'
import { countNewLeads } from '@/server/leads'
import { listTracks } from '@/server/music'
import '@/styles/player.css'

// Отправка трека в Telegram (server action из плеера на любой странице) грузит до 50 МБ.
export const maxDuration = 60

// Страницы кабинета с оболочкой. Вход (/dashboard/login) лежит снаружи группы и без неё.
export default async function ShellLayout({ children }: { children: ReactNode }) {
  const session = await requireOwnerPage()
  return (
    <AppShell email={session.user.email} tracks={await listTracks()} newLeads={await countNewLeads()}>
      {children}
    </AppShell>
  )
}
