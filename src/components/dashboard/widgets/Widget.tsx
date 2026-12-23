'use client'

import type { KeyboardEvent, PointerEvent } from 'react'
import type { ClicksData } from '@/lib/dashboard/clicks'
import type { BotStatusView } from '@/server/bot/status'
import type { DocItem } from '@/lib/documents'
import { WIDGETS, type WidgetId, type WidgetSize } from '@/lib/dashboard/layout'
import { PlayerWidget } from '@/components/dashboard/music/PlayerWidget'
import { BotStatus } from './BotStatus'
import { OrderClicks } from './OrderClicks'
import { QuickUpload } from './QuickUpload'
import { RecentDocs } from './RecentDocs'
import { RecentNotes, type NoteItem } from './RecentNotes'

export type WidgetData = { clicks: ClicksData; docs: DocItem[]; docsTotal: number; notes: NoteItem[]; notesTotal: number; bot: BotStatusView; botRecords: string[] }

type Props = WidgetData & {
  id: WidgetId
  size: WidgetSize
  editing: boolean
  onPress: (e: PointerEvent<HTMLElement>) => void
  onGrip: (e: PointerEvent<HTMLElement>) => void
  onGripKey: (e: KeyboardEvent) => void
  onMoveKey: (e: KeyboardEvent<HTMLElement>) => void
  onRemove: () => void
}

export function Widget({ id, size, editing, clicks, docs, docsTotal, notes, notesTotal, bot, botRecords, onPress, onGrip, onGripKey, onMoveKey, onRemove }: Props) {
  const { title } = WIDGETS[id]
  return (
    <div className={`tile w-${size}`} data-widget={id} data-size={size} onPointerDown={onPress}>
      <div className="tile-card" tabIndex={editing ? 0 : undefined} role={editing ? 'group' : undefined} aria-label={editing ? title : undefined} onKeyDown={onMoveKey}>
        <section className="widget" inert={editing}>
          {/* key: при смене размера содержимое проявляется заново */}
          <div className="tile-body" key={size}>
            {id === 'orderClicks' && <OrderClicks data={clicks} size={size} />}
            {id === 'botStatus' && <BotStatus bot={bot} size={size} records={botRecords} />}
            {id === 'quickUpload' && <QuickUpload size={size} docs={docs} />}
            {id === 'recentDocs' && <RecentDocs docs={docs} total={docsTotal} size={size} />}
            {id === 'recentNotes' && <RecentNotes notes={notes} total={notesTotal} size={size} />}
            {id === 'player' && <PlayerWidget size={size} />}
          </div>
        </section>
        {editing && (
          <>
            <span className="tile-badge" aria-hidden="true">
              {size}
            </span>
            <button type="button" className="tile-del" aria-label={`Убрать «${title}»`} onClick={onRemove}>
              <i />
            </button>
            <button type="button" className="tile-grip" aria-label={`Размер блока «${title}»: ${size}. Стрелки меняют`} onPointerDown={onGrip} onKeyDown={onGripKey}>
              <svg viewBox="0 0 52 52" aria-hidden="true">
                <path d="M42 22A22 22 0 0 1 22 42" />
              </svg>
            </button>
          </>
        )}
      </div>
    </div>
  )
}
