import type { ReactNode } from 'react'
import { AppShell } from '@/components/dashboard/AppShell'
import { requireOwnerPage } from '@/server/guard'
import { listTracks } from '@/server/music'
import '@/styles/player.css'

// Страницы кабинета с оболочкой. Вход (/dashboard/login) лежит снаружи группы и без неё.
export default async function ShellLayout({ children }: { children: ReactNode }) {
  const session = await requireOwnerPage()
  return (
    <AppShell email={session.user.email} tracks={await listTracks()}>
      {children}
    </AppShell>
  )
}
