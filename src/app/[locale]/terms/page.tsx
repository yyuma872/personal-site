import type { Metadata } from 'next'
import { DocPage } from '@/components/pages/DocPage'
import { pageMetadata } from '@/lib/page-metadata'

type Props = { params: Promise<{ locale: string }> }

// Только известные локали: /de и прочее дают 404 без рендера.
export const dynamicParams = false

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(params, 'docs.terms', '/terms')
}

export default function Page() {
  return <DocPage doc="terms" />
}
