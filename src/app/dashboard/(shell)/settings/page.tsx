import type { Metadata } from 'next'
import { SettingsPanel } from '@/components/dashboard/SettingsPanel'
import { requireOwnerPage } from '@/server/guard'

export const metadata: Metadata = { title: 'Настройки' }

export default async function SettingsPage() {
  const session = await requireOwnerPage()
  return (
    <>
      <header className="page-head">
        <div>
          <p className="label">Кабинет</p>
          <h1 className="page-title">
            Настройки <em className="hl">кабинета</em>
          </h1>
        </div>
      </header>
      <SettingsPanel email={session.user.email} />
    </>
  )
}
