import type { ReactNode } from 'react'
import { WIDGETS, type WidgetId } from '@/lib/dashboard/layout'

export const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M4 10 10 4M5 4h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export function WidgetHead({ id, children }: { id: WidgetId; children?: ReactNode }) {
  return (
    <header className="w-head">
      <h2 className="w-title">{WIDGETS[id].title}</h2>
      {children}
    </header>
  )
}
