import type { Metadata } from 'next'
import { ResumePage } from '@/components/pages/ResumePage'
import { pageMetadata } from '@/lib/page-metadata'

type Props = { params: Promise<{ locale: string }> }

// Только известные локали: /de и прочее дают 404 без рендера.
export const dynamicParams = false

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(params, 'resume', '/resume')
}

export default async function Page({ params }: Props) {
  return <ResumePage locale={(await params).locale} />
}
