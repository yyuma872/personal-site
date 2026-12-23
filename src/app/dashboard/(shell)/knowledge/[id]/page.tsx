import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { FolderView } from '@/components/dashboard/knowledge/FolderView'
import { PageView } from '@/components/dashboard/knowledge/PageView'
import { SecretView } from '@/components/dashboard/knowledge/vault/SecretView'
import { requireOwnerPage } from '@/server/guard'
import { getPage } from '@/server/kb'

export const metadata: Metadata = { title: 'База знаний' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerPage()
  const { id } = await params
  const page = await getPage(id).catch(() => null)
  if (!page) notFound()
  // Серверу известен только id: содержимое придёт шифротекстом и откроется в браузере.
  if (page.kind === 'secret') return <SecretView key={page.id} id={page.id} />
  const data = { id: page.id, title: page.title, icon: page.icon, cover: page.cover, content: Array.isArray(page.content) ? page.content : [], version: page.version, updatedAt: page.updatedAt.toISOString() }
  return page.kind === 'folder' ? <FolderView key={page.id} page={data} /> : <PageView key={page.id} page={data} />
}
