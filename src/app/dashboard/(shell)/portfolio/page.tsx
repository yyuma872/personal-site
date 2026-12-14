import type { Metadata } from 'next'
import { ComingSoon } from '@/components/dashboard/ComingSoon'
import { requireOwnerPage } from '@/server/guard'

export const metadata: Metadata = { title: 'Портфолио' }

export default async function Page() {
  await requireOwnerPage()
  return <ComingSoon title="Управление" hl="портфолио" note="Раздел откроется в одной из следующих задач этапа." />
}
