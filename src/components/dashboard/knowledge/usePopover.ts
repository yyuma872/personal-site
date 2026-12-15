import { useEffect, useRef, useState } from 'react'

// Всплывающее меню: закрывается по Esc (фокус возвращается на кнопку) и по клику снаружи. Стрелки двигают фокус по пунктам.
export function usePopover() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const items = () => [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]
    items()[0]?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        root.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const list = items()
        const at = list.indexOf(document.activeElement as HTMLElement)
        if (!list.length) return
        e.preventDefault()
        list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus()
      }
    }
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])
  return { open, setOpen, root }
}
