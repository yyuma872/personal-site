'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { deletePage } from '@/server/kb'
import { useKb } from './kb-context'

// Подтверждение удаления страницы или папки со всем содержимым.
export function DeleteDialog({ id, title, text, onClose }: { id: string; title: string; text: string; onClose: () => void }) {
  const router = useRouter()
  const { removeSubtree } = useKb()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const remove = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await deletePage(id)
      removeSubtree(id)
      router.push('/dashboard/knowledge')
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <dialog ref={dialog} className="kb-confirm" aria-labelledby="kb-del-title" onClose={onClose} data-confirm="">
      <h2 id="kb-del-title">Удалить «{title}»?</h2>
      <p>{text} Это нельзя отменить.</p>
      {failed && <p role="alert" style={{ color: 'var(--danger)' }}>Не получилось удалить, попробуйте ещё раз.</p>}
      <form method="dialog">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => dialog.current?.close()} disabled={busy}>
          Отмена
        </button>
        <button type="button" className="btn btn-danger btn-sm" onClick={remove} disabled={busy} data-confirm-delete="">
          Удалить
        </button>
      </form>
    </dialog>
  )
}
