'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { usePopover } from './usePopover'

export type MenuItem = { label: string; disabled?: boolean; onSelect: () => void }

// Кнопка с меню в дереве. Дерево прокручивается и обрезает всё внутри себя: меню живёт в top layer (popover)
// и ставится по координатам кнопки.
export function TreeMenu({ label, menuLabel, className, items, children, ...data }: { label: string; menuLabel: string; className: string; items: MenuItem[]; children: ReactNode } & Record<`data-${string}`, string>) {
  const { open, setOpen, root } = usePopover()
  const pop = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = pop.current
    const btn = root.current?.querySelector('button')
    if (!open || !el || !btn) return
    const r = btn.getBoundingClientRect()
    el.showPopover()
    el.style.top = `${Math.min(r.bottom + 4, window.innerHeight - el.offsetHeight - 8)}px`
    el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, window.innerWidth - el.offsetWidth - 8))}px`
  }, [open, root])
  return (
    <div className="t-menu-wrap" ref={root}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)} {...data}>
        {children}
      </button>
      {open && (
        <div ref={pop} popover="manual" className="menu-pop node-pop" role="menu" aria-label={menuLabel}>
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" disabled={it.disabled} onClick={() => { setOpen(false); it.onSelect() }}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
