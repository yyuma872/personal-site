import type { Metadata } from 'next'
import { PortfolioView } from '@/components/dashboard/portfolio/PortfolioView'
import { requireOwnerPage } from '@/server/guard'
import { listAllWorks } from '@/server/works-store'
import '@/styles/portfolio-admin.css'

export const metadata: Metadata = { title: 'Портфолио' }

export default async function Page() {
  await requireOwnerPage()
  return <PortfolioView initial={await listAllWorks()} />
}
