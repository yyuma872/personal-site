import type { ReactNode } from 'react'
import '@/styles/not-found.css'

type Props = { label: string; title: ReactNode; lead: ReactNode; actions: ReactNode }

// Страница 404: крупный заголовок с одним выделенным словом, контурные «404» и лаймовый курсор терминала.
export function NotFoundView({ label, title, lead, actions }: Props) {
  return (
    <main className="nf wrap" data-page="not-found">
      <div className="nf-copy">
        <p className="label nf-label">{label}</p>
        <h1>{title}</h1>
        <div className="lead">{lead}</div>
        <div className="nf-actions">{actions}</div>
      </div>
      <div className="nf-mark" aria-hidden="true">
        <span>404</span>
        <i />
      </div>
    </main>
  )
}
