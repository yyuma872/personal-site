import type { ReactNode } from 'react'
import { AppShell } from '@/components/dashboard/AppShell'
import { requireOwnerPage } from '@/server/guard'

// Страницы кабинета с оболочкой. Вход (/dashboard/login) лежит снаружи группы и без неё.
export default async function ShellLayout({ children }: { children: ReactNode }) {
  const session = await requireOwnerPage()
  return <AppShell email={session.user.email}>{children}</AppShell>
}
