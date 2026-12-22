'use client'

import { useCallback, useRef, useState, useTransition } from 'react'
import { AnimatePresence, MotionConfig } from 'motion/react'
import type { BotStatusView } from '@/server/bot/status'
import type { ClicksData } from '@/lib/dashboard/clicks'
import type { DocItem } from '@/lib/documents'
import { tileOf, WIDGET_IDS, type Tile } from '@/lib/dashboard/layout'
import { saveLayout } from '@/server/dashboard'
import { WidgetPicker } from './WidgetPicker'
import { useTiles } from './useTiles'
import type { NoteItem } from './widgets/RecentNotes'
import { Widget, type WidgetData } from './widgets/Widget'

type Props = WidgetData & { initial: Tile[]; dateLabel: string; greeting: { lead: string; word: string } }

export function DashboardView({ initial, dateLabel, greeting, ...data }: Props) {
  const [editing, setEditing] = useState(false)
  const [picker, setPicker] = useState(false)
  const [error, setError] = useState(false)
  const [pending, start] = useTransition()
  const addRef = useRef<HTMLButtonElement>(null)
  const { grid, tiles, change, reset, resize, press, gripKey, moveKey } = useTiles(initial, () => setEditing(true))
  const options = WIDGET_IDS.filter((id) => !tiles.some((t) => t.id === id))
  const closePicker = useCallback((refocus: boolean) => {
    setPicker(false)
    if (refocus) addRef.current?.focus()
  }, [])

  // «Готово» сохраняет расстановку на сервере; пока не сохранилось, правка не закрывается.
  const toggle = () => {
    setPicker(false)
    if (!editing) return setEditing(true)
    start(async () => {
      try {
        reset(await saveLayout(tiles))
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
                  change((t) => [...t, tileOf(id)])
                  closePicker(true)
                }}
              />
            )}
          </AnimatePresence>
        </div>
      </header>
      {editing && <p className="small edit-hint">Тяните за дугу в уголке, чтобы изменить размер, за сам блок, чтобы переставить. С клавиатуры: стрелки на дуге и Alt со стрелками на блоке.</p>}
      <div
        ref={grid}
        className={`dash-grid${editing ? ' is-editing' : ''}`}
        data-dash-grid=""
        data-editing={editing ? '' : undefined}
        // Отпускание после долгого нажатия не должно открыть ссылку внутри блока.
        onClickCapture={(e) => editing && !(e.target as HTMLElement).closest('button') && e.preventDefault()}
      >
        {tiles.map(({ id, size }) => (
          <Widget
            key={id}
            id={id}
            size={size}
            editing={editing}
            {...data}
            onPress={(e) => press(id, editing, e)}
            onGrip={(e) => resize(id, e)}
            onGripKey={(e) => gripKey(id, e)}
            onMoveKey={(e) => editing && moveKey(id, e)}
            onRemove={() => change((t) => t.filter((x) => x.id !== id))}
          />
        ))}
      </div>
    </MotionConfig>
  )
}
