import type { Metadata } from 'next'
import { ComingSoon } from '@/components/dashboard/ComingSoon'
import { requireOwnerPage } from '@/server/guard'

export const metadata: Metadata = { title: 'Документы' }

export default async function Page() {
  await requireOwnerPage()
  return <ComingSoon title="Мои" hl="документы" note="Раздел откроется в следующей задаче этапа: зашифрованное хранилище документов." />
}
