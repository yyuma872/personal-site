import type { Metadata } from 'next'
import { ComingSoon } from '@/components/dashboard/ComingSoon'
import { requireOwnerPage } from '@/server/guard'

export const metadata: Metadata = { title: 'База знаний' }

export default async function Page() {
  await requireOwnerPage()
  return <ComingSoon title="База" hl="знаний" note="Раздел откроется в этапе базы знаний." />
}
