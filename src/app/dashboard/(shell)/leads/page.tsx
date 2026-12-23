import type { Metadata } from 'next'
import { LeadsView } from '@/components/dashboard/leads/LeadsView'
import { requireOwnerPage } from '@/server/guard'
import { listLeads } from '@/server/leads'
import '@/styles/knowledge.css'
import '@/styles/projects.css'
import '@/styles/leads.css'

export const metadata: Metadata = { title: 'Заявки' }

export default async function LeadsPage() {
  await requireOwnerPage()
  return <LeadsView leads={await listLeads()} />
}
