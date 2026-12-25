import type { ReactNode } from 'react'
import { AppShell } from '@/components/dashboard/AppShell'
import { getEnv } from '@/env'
import { requireOwnerPage } from '@/server/guard'
import { countNewLeads } from '@/server/leads'
import { listTracks } from '@/server/music'
import '@/styles/player.css'

// Отправка трека в Telegram (server action из плеера на любой странице) грузит до 50 МБ.
export const maxDuration = 60

// Страницы кабинета с оболочкой. Вход (/dashboard/login) лежит снаружи группы и без неё.
// Счётчик заявок не должен ронять весь кабинет (например, миграции ещё не применены).
const newLeads = () =>
  countNewLeads().catch((e: { name?: string }) => {
    console.error('кабинет: счётчик заявок', e.name)
    return 0
  })

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const session = await requireOwnerPage()
  return (
    <AppShell email={session.user.email} tracks={await listTracks()} newLeads={getEnv().LEADS_STORE === 'on' ? await newLeads() : null}>
      {children}
    </AppShell>
  )
}
