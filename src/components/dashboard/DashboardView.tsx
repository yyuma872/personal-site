'use client'

import { useCallback, useRef, useState, useTransition } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import type { BotStatusView } from '@/server/bot/status'
import type { ClicksData } from '@/lib/dashboard/clicks'
import type { DocItem } from '@/lib/documents'
import { WIDGET_IDS, type WidgetId } from '@/lib/dashboard/layout'
import { saveLayout } from '@/server/dashboard'
import { EASE_OUT } from '@/components/shell/motion'
import { EditLayout } from './EditLayout'
import { WidgetPicker } from './WidgetPicker'
import type { NoteItem } from './widgets/RecentNotes'
import { Widget } from './widgets/Widget'

type Props = { initial: WidgetId[]; clicks: ClicksData; docs: DocItem[]; notes: NoteItem[]; bot: BotStatusView; dateLabel: string; greeting: { lead: string; word: string } }

const exit = { opacity: 0, transition: { duration: 0.15 } }

export function DashboardView({ initial, clicks, docs, notes, bot, dateLabel, greeting }: Props) {
  const [order, setOrder] = useState(initial)
  const [editing, setEditing] = useState(false)
  const [picker, setPicker] = useState(false)
  const [error, setError] = useState(false)
  const [pending, start] = useTransition()
  const addRef = useRef<HTMLButtonElement>(null)
  const options = WIDGET_IDS.filter((id) => !order.includes(id))
  const closePicker = useCallback((refocus: boolean) => {
    setPicker(false)
    if (refocus) addRef.current?.focus()
  }, [])

  // «Готово» сохраняет порядок на сервере; пока не сохранилось, правка не закрывается.
  const toggle = () => {
    setPicker(false)
    if (!editing) return setEditing(true)
    start(async () => {
      try {
        setOrder(await saveLayout(order))
        setError(false)
        setEditing(false)
      } catch {
        setError(true)
      }
    })
  }

  return (
    <MotionConfig reducedMotion="user">
      <header className="page-head">
        <div>
          <p className="label">{dateLabel}</p>
          <h1 className="page-title">
            {greeting.lead} <em className="hl">{greeting.word}</em>
          </h1>
        </div>
        <div className="tools">
          {error && <span className="field-error" role="alert" data-save-error="">Не сохранилось, попробуйте ещё раз</span>}
          {editing && (
            <button ref={addRef} type="button" className="btn btn-secondary btn-sm" data-widget-add="" aria-expanded={picker} onClick={() => setPicker((p) => !p)}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              Добавить блок
            </button>
          )}
          <button type="button" className={`btn btn-sm ${editing ? 'btn-primary' : 'btn-secondary'}`} data-edit-layout="" disabled={pending} onClick={toggle}>
            {editing ? 'Готово' : 'Изменить блоки'}
          </button>
          <AnimatePresence>
            {editing && picker && (
              <WidgetPicker
                key="picker"
                options={options}
                anchor={addRef}
                onClose={closePicker}
                onPick={(id) => {
                  setOrder((o) => [...o, id])
                  closePicker(true)
                }}
              />
            )}
          </AnimatePresence>
        </div>
      </header>
      <div className="stack">
        <AnimatePresence initial={false}>
          {editing ? (
            <motion.div key="edit" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={exit} transition={{ duration: 0.3, ease: EASE_OUT }}>
              <EditLayout order={order} setOrder={setOrder} onRemove={(id) => setOrder((o) => o.filter((x) => x !== id))} />
            </motion.div>
          ) : (
            <motion.div key="grid" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={exit} transition={{ duration: 0.3, ease: EASE_OUT }}>
              <div className="dash-grid" data-dash-grid="">
                {order.map((id) => (
                  <Widget key={id} id={id} clicks={clicks} docs={docs} notes={notes} bot={bot} />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
