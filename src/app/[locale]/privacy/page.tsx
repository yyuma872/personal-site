import type { Metadata } from 'next'
import { DocPage } from '@/components/pages/DocPage'
import { leadsStored } from '@/lib/leads-mode'
import { pageMetadata } from '@/lib/page-metadata'

type Props = { params: Promise<{ locale: string }> }

// Только известные локали: /de и прочее дают 404 без рендера.
export const dynamicParams = false

// Текст зависит от того, хранит ли сайт заявки.
const doc = () => (leadsStored() ? 'policyStore' : 'policy')

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(params, `docs.${doc()}`, '/privacy')
}

export default function Page() {
  return <DocPage doc={doc()} />
}
