'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { usePlayer } from '@/components/player/PlayerProvider'
import { authClient } from '@/lib/auth-client'
import { announceLock } from '@/lib/vault/browser'

export function SignOutButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const { engine } = usePlayer()
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        announceLock()
        engine.destroy()
        await authClient.signOut()
        router.replace('/dashboard/login')
      }}
    >
      Выйти
    </button>
  )
}
