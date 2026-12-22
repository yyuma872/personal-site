'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'

export function RefreshButton() {
  const router = useRouter()
  const [busy, start] = useTransition()
  return (
    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} aria-busy={busy} onClick={() => start(() => router.refresh())}>
      Обновить
    </button>
  )
}
