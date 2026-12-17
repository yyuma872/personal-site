'use client'

import { Reorder, motion, useDragControls } from 'motion/react'
import { SIZE_NAME, WIDGETS, type WidgetId } from '@/lib/dashboard/layout'
import { EASE_OUT } from '@/components/shell/motion'

const Grip = () => (
  <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true">
    {[3, 9, 15].map((y) => (
      <g key={y}>
        <circle cx="4" cy={y} r="1.5" fill="currentColor" />
        <circle cx="10" cy={y} r="1.5" fill="currentColor" />
      </g>
    ))}
  </svg>
)

type Props = { order: WidgetId[]; setOrder: (o: WidgetId[]) => void; onRemove: (id: WidgetId) => void }

function EditRow({ id, index, order, setOrder, onRemove }: Props & { id: WidgetId; index: number }) {
  const controls = useDragControls()
  const W = WIDGETS[id]
  const move = (dir: 1 | -1) => {
    const j = index + dir
    if (j < 0 || j >= order.length) return
    const next = [...order]
    ;[next[index], next[j]] = [next[j], next[index]]
    setOrder(next)
  }
  return (
    <Reorder.Item as="li" value={id} data-widget={id} className="edit-row" dragListener={false} dragControls={controls} whileDrag={{ scale: 1.02 }} transition={{ duration: 0.2, ease: EASE_OUT }}>
      <button
        type="button"
        className="drag-handle"
        data-drag-handle=""
        aria-label={`Переместить «${W.title}», Alt и стрелки вверх или вниз`}
        onPointerDown={(e) => {
          e.preventDefault()
          controls.start(e)
        }}
        onKeyDown={(e) => {
          if (e.altKey && e.key === 'ArrowDown') {
            e.preventDefault()
            move(1)
          }
          if (e.altKey && e.key === 'ArrowUp') {
            e.preventDefault()
            move(-1)
          }
        }}
      >
        <Grip />
      </button>
      <span className={`size-glyph s-${W.size}`} aria-hidden="true" />
      <span className="edit-name">
        {W.title}
        <span className="small">{SIZE_NAME[W.size]}</span>
      </span>
      <button type="button" className="icon-btn icon-btn-s" aria-label={`Убрать «${W.title}»`} onClick={() => onRemove(id)}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 7h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </Reorder.Item>
  )
}

export function EditLayout({ order, setOrder, onRemove }: Props) {
  return (
    <div className="edit" data-editing="">
      <div>
        <p className="small edit-hint">Тяните блок за ручку слева. С клавиатуры: фокус на ручке, Alt и стрелка вверх или вниз.</p>
        <Reorder.Group as="ol" axis="y" values={order} onReorder={setOrder} className="edit-list">
          {order.map((id, i) => (
            <EditRow key={id} id={id} index={i} order={order} setOrder={setOrder} onRemove={onRemove} />
          ))}
        </Reorder.Group>
      </div>
      <div className="edit-map" aria-hidden="true">
        <p className="label">Так встанет сетка</p>
        <div className="map-grid">
          {order.map((id) => (
            <motion.div layout key={id} className={`map-cell w-${WIDGETS[id].size}`} transition={{ duration: 0.25, ease: [0.77, 0, 0.175, 1] }}>
              {WIDGETS[id].map}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  )
}
