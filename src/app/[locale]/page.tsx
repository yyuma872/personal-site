import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/page-metadata'
import { Landing } from '@/components/landing/Landing'
import '@/styles/landing.css'

type Props = { params: Promise<{ locale: string }> }

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(params, 'home', '')
}

export default function Page() {
  return <Landing />
}
