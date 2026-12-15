import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageView } from '@/components/dashboard/knowledge/PageView'
import { requireOwnerPage } from '@/server/guard'
import { getPage } from '@/server/kb'

export const metadata: Metadata = { title: 'База знаний' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerPage()
  const { id } = await params
  const page = await getPage(id).catch(() => null)
  if (!page) notFound()
  return (
    <PageView
      key={page.id}
      page={{ id: page.id, title: page.title, icon: page.icon, cover: page.cover, content: Array.isArray(page.content) ? page.content : [], version: page.version, updatedAt: page.updatedAt.toISOString() }}
    />
  )
}
