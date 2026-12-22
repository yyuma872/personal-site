import type { ReactNode } from 'react'
import Link from 'next/link'
import { WIDGETS, type WidgetId, type WidgetSize } from '@/lib/dashboard/layout'

export const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M4 10 10 4M5 4h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export function WidgetHead({ id, size, children }: { id: WidgetId; size: WidgetSize; children?: ReactNode }) {
  return (
    <header className="w-head">
      <h2 className="w-title">{size === 'S' ? WIDGETS[id].short : WIDGETS[id].title}</h2>
      {children}
    </header>
  )
}

// Маленький блок списка: только число, весь блок ведёт в раздел.
export function BigCount({ id, n, caption, href }: { id: WidgetId; n: number; caption: string; href: string }) {
  return (
    <>
      <WidgetHead id={id} size="S" />
      <Link className="w-count" href={href}>
        <span className="w-big">{n}</span>
        <span className="bot-meta">{caption}</span>
      </Link>
    </>
  )
}
