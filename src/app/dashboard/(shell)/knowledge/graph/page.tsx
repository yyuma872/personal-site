import type { Metadata } from 'next'
import { z } from 'zod'
import { GraphLoader } from '@/components/dashboard/knowledge/graph/GraphLoader'
import { requireOwnerPage } from '@/server/guard'

export const metadata: Metadata = { title: 'Граф' }

// ?page=<id> — локальный граф вокруг страницы. Данные запрашивает сам клиент.
export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  await requireOwnerPage()
  const center = z.string().uuid().safeParse((await searchParams).page)
  const id = center.success ? center.data.toLowerCase() : null
  return <GraphLoader key={id ?? 'all'} center={id} />
}
