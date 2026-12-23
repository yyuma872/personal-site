import type { ReactNode } from 'react'
import { KbFrame } from '@/components/dashboard/knowledge/KbFrame'
import { requireOwnerPage } from '@/server/guard'
import { getKbSort, listTags, listTree } from '@/server/kb'
import '@/styles/knowledge.css'

// Дерево страниц и верхняя строка общие для списка и страницы; редактор в них не входит (грузится отдельно).
export default async function KnowledgeLayout({ children }: { children: ReactNode }) {
  await requireOwnerPage()
  const [tree, tags, sort] = await Promise.all([listTree(), listTags(), getKbSort()])
  return (
    <KbFrame initial={tree} tags={tags} sort={sort}>
      {children}
    </KbFrame>
  )
}
