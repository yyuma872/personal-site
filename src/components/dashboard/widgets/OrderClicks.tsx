'use client'

import { useState } from 'react'
import { motion } from 'motion/react'
import type { ClicksData } from '@/lib/dashboard/clicks'
import { EASE_OUT } from '@/components/shell/motion'
import type { WidgetSize } from '@/lib/dashboard/layout'
import { WidgetHead } from './parts'

type Range = 7 | 30
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0)
// День приходит строкой «2026-12-14»: форматируем в UTC, чтобы сервер и браузер выдали одно и то же.
const fmt = (day: string, opts: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString('ru-RU', { ...opts, timeZone: 'UTC' })

export function OrderClicks({ data, size }: { data: ClicksData; size: WidgetSize }) {
  const [range, setRange] = useState<Range>(7)
  const [hover, setHover] = useState<number | null>(null)
  const n = data.counts.length
  const cur = data.counts.slice(n - range)
  const curDays = data.days.slice(n - range)
  const prev = sum(data.counts.slice(n - 2 * range, n - range))
  const total = sum(cur)
  const delta = prev > 0 ? Math.round(((total - prev) / prev) * 100) : null
  const max = Math.max(...cur, 1)
  const r30 = range === 30 ? ' r30' : ''
  const axis = range === 7 ? curDays.map((d) => fmt(d, { weekday: 'short' })) : [0, 15, 29].map((i) => fmt(curDays[i], { day: 'numeric', month: 'long' }))

  return (
    <>
      <WidgetHead id="orderClicks" size={size}>
        {size === 'L' && (
        <div className="seg seg-s" role="group" aria-label="Период">
          {([7, 30] as const).map((r) => (
            <button
              key={r}
              type="button"
              data-range={r}
              aria-pressed={range === r}
              onClick={() => {
                setRange(r)
                setHover(null)
              }}
            >
              {r} дней
            </button>
          ))}
        </div>
        )}
      </WidgetHead>
      <div className="clk-sum" aria-live="polite">
        <span className="clk-num" data-clicks-total="">{hover == null ? total : cur[hover]}</span>
        <span className="clk-cap">
          {hover == null ? (
            <>
              за {range} дней
              {delta != null && (
                <>
                  {' · '}
                  <b>{delta >= 0 ? '+' : '−'}{Math.abs(delta)}%</b> к прошлым {range}
                </>
              )}
            </>
          ) : (
            fmt(curDays[hover], { day: 'numeric', month: 'long' })
          )}
        </span>
      </div>
      {size !== 'S' && (
      <div className={'clk-chart' + r30} role="img" aria-label={`Клики за ${range} дней: всего ${total}, больше всего ${Math.max(...cur)} в день`} onPointerLeave={() => setHover(null)}>
        {cur.map((v, i) => (
          <div key={`${range}-${i}`} className="clk-col" onPointerEnter={() => setHover(i)}>
            <motion.span
              data-bar=""
              className={'clk-bar' + (i === range - 1 ? ' is-today' : '')}
              style={{ height: `${(v / max) * 100}%`, minHeight: 2 }}
              initial={{ scaleY: 0.4, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ duration: 0.28, ease: EASE_OUT, delay: i * (range === 7 ? 0.025 : 0.006) }}
            />
          </div>
        ))}
      </div>
      )}
      {size === 'L' && (
      <div className={'clk-axis' + r30} aria-hidden="true">
        {axis.map((a, i) => (
          <span key={i}>{a}</span>
        ))}
      </div>
      )}
    </>
  )
}
