import type { Metadata } from 'next'
import { DocumentsView } from '@/components/dashboard/documents/DocumentsView'
import { listDocuments } from '@/server/documents'
import { requireOwnerPage } from '@/server/guard'
import '@/styles/documents.css'

export const metadata: Metadata = { title: 'Документы' }

export default async function Page() {
  await requireOwnerPage()
  return <DocumentsView initial={await listDocuments()} />
}
