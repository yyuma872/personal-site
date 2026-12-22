'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import type { Stage } from '@/lib/projects/types'
import { PROJECT_STATUS_LABELS, STAGE_STATUS_LABELS, type ProjectStatus } from '@/lib/projects/types'

// Модальное окно на <dialog>: ловушку фокуса и Escape даёт браузер.
export function Dialog({ labelledBy, className = '', onClose, children }: { labelledBy: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    ref.current?.showModal()
    return () => {
      if (opener?.isConnected) opener.focus()
    }
  }, [])
  return (
    <dialog ref={ref} className={`pj-dialog ${className}`} aria-labelledby={labelledBy} onClose={onClose}>
      {children}
    </dialog>
  )
}

export function Confirm({ title, text, busy, error, onConfirm, onClose }: { title: string; text: string; busy?: boolean; error?: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog labelledBy="pj-confirm-title" className="pj-confirm" onClose={onClose}>
      <h2 id="pj-confirm-title">{title}</h2>
      <p>{text} Это нельзя отменить.</p>
      {error && <p role="alert" className="pj-error">{error}</p>}
      <div className="pj-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={busy}>Отмена</button>
        <button type="button" className="btn btn-danger btn-sm" onClick={onConfirm} disabled={busy} data-confirm-delete="">Удалить</button>
      </div>
    </Dialog>
  )
}

export const StatusWord = ({ status }: { status: ProjectStatus }) => (
  <span className="pj-status" data-status={status}>
    <i aria-hidden="true" />
    {PROJECT_STATUS_LABELS[status]}
  </span>
)

// Полоска этапов: по отрезку на этап, состояние видно по заливке и названо для читалки.
export function StageBar({ stages }: { stages: Pick<Stage, 'status'>[] }) {
  const done = stages.filter((s) => s.status === 'done').length
  const doing = stages.filter((s) => s.status === 'doing').length
  return (
    <span className="pj-stagebar" role="img" aria-label={`${STAGE_STATUS_LABELS.done}: ${done} из ${stages.length}, в работе: ${doing}`}>
      {stages.map((s, i) => (
        <i key={i} data-status={s.status} />
      ))}
    </span>
  )
}

export function download(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}
