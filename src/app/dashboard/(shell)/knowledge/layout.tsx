import type { ReactNode } from 'react'
import { KbFrame } from '@/components/dashboard/knowledge/KbFrame'
import { requireOwnerPage } from '@/server/guard'
import { listTree } from '@/server/kb'
import '@/styles/knowledge.css'

// Дерево страниц и верхняя строка общие для списка и страницы; редактор в них не входит (грузится отдельно).
export default async function KnowledgeLayout({ children }: { children: ReactNode }) {
  await requireOwnerPage()
  return <KbFrame initial={await listTree()}>{children}</KbFrame>
}
