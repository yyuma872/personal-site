'use client'

import { useEffect, useRef, type RefObject } from 'react'
import { motion } from 'motion/react'
import { SIZE_NAME, WIDGETS, type WidgetId } from '@/lib/dashboard/layout'
import { EASE_OUT } from '@/components/shell/motion'

type Props = { options: WidgetId[]; onPick: (id: WidgetId) => void; onClose: (refocus: boolean) => void; anchor: RefObject<HTMLButtonElement | null> }

export function WidgetPicker({ options, onPick, onClose, anchor }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('button')?.focus()
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose(true)
      }
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [anchor, onClose])
  return (
    <motion.div
      ref={ref}
      className="picker glass"
      role="dialog"
      aria-label="Добавить блок"
      data-widget-picker=""
      initial={{ opacity: 0, scale: 0.96, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12, ease: EASE_OUT } }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      <p className="picker-title">Добавить блок</p>
      {options.length ? (
        <ul>
          {options.map((id) => (
            <li key={id}>
              <button type="button" className="pick" data-widget-type={id} onClick={() => onPick(id)}>
                <span className={`size-glyph s-${WIDGETS[id].size}`} aria-hidden="true" />
                <span>
                  <b>{WIDGETS[id].title}</b>
                  <span className="small">{WIDGETS[id].desc || SIZE_NAME[WIDGETS[id].size]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small" style={{ padding: '0 8px 8px' }}>Все блоки уже на панели.</p>
      )}
    </motion.div>
  )
}
