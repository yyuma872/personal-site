'use client'

import { useEffect, useRef, type ReactNode } from 'react'

// Окно на <dialog>: ловушку фокуса и Escape даёт браузер. Нажатие мимо закрывает.
export function MusicDialog({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
  }, [])
  return (
    <dialog ref={ref} className={`mu-dialog ${className}`} aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="mu-dialog-body">
        <h2>{title}</h2>
        {children}
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </dialog>
  )
}
