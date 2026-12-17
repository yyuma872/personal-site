'use client'

import { useKb } from './kb-context'

// Без спиннера: тихая точка и время последнего сохранения.
export function SaveStatus() {
  const { status } = useKb()
  const text =
    status.kind === 'saved' ? `Сохранено в ${status.at}` : status.kind === 'dirty' ? 'Есть несохранённое' : status.kind === 'error' ? 'Не сохранено, повторю' : status.kind === 'conflict' ? 'Не сохранено' : ''
  const cls = 'kb-status' + (status.kind === 'dirty' ? ' is-dirty' : '') + (status.kind === 'error' || status.kind === 'conflict' ? ' is-error' : '')
  return (
    <span className={cls} data-save-status="" data-state={status.kind} aria-live="polite">
      {text && <i aria-hidden="true" />}
      {text}
    </span>
  )
}
