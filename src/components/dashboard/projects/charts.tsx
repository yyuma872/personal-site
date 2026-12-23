'use client'

// Графики на SVG без библиотек. Один ряд на график — один нейтральный цвет, синий только у выделенного.
// Значения: наведение, касание и стрелки с клавиатуры; для читалок — таблица рядом.
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { commitsWord, heatmapGrid, ruDay } from '@/lib/projects/view'

// Ширина контейнера в пикселях: колонки не толще 24px и не искажаются растяжением.
function useWidth() {
  const [width, setWidth] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    if (!el) return
    observer.current = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.current.observe(el)
    setWidth(el.clientWidth)
  }, [])
  return [ref, width] as const
}

const H = 132
const TOP = 6

// Колонка: скруглён только конец с данными, у основания прямой угол.
function column(x: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x} ${H}V${H - h + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${H}z`
}

export function Columns({ title, values, label, ticks, mark }: {
  title: string
  values: number[]
  /** Название столбца: «14 декабря», «вторник», «09:00». */
  label: (i: number) => string
  ticks: { at: number; text: string }[]
  /** Выделенный столбец (синим). */
  mark?: number
}) {
  const [ref, width] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const n = values.length
  const max = Math.max(1, ...values)
  const slot = width / n
  const bar = Math.max(1, Math.min(24, slot - (slot > 6 ? 2 : slot > 3 ? 1 : 0)))
  const pick = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))))
  }
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    setAt((i) => Math.max(0, Math.min(n - 1, i === null ? (d > 0 ? 0 : n - 1) : i + d)))
  }
  const total = values.reduce((s, v) => s + v, 0)
  const shown = at !== null && at < n ? at : null
  return (
    <figure className="pj-chart" data-chart={title}>
      <figcaption>
        <h3>{title}</h3>
        <p className="pj-readout" aria-live="polite" data-readout="">
          {shown === null ? (
            <>максимум {Math.max(0, ...values)}</>
          ) : (
            <>
              <b>{values[shown]}</b> {commitsWord(values[shown])}, {label(shown)}
            </>
          )}
        </p>
      </figcaption>
      <div
        ref={ref}
        className="pj-plot"
        tabIndex={0}
        role="group"
        aria-label={`${title}: всего ${total}. Стрелки влево и вправо читают значения.`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
        onKeyDown={key}
        onBlur={() => setAt(null)}
      >
        <svg width="100%" height={H} aria-hidden="true">
          <line className="pj-grid" x1="0" x2="100%" y1={TOP} y2={TOP} />
          <line className="pj-base" x1="0" x2="100%" y1={H - 0.5} y2={H - 0.5} />
          {width > 0 && shown !== null && <rect className="pj-cross" x={slot * shown} width={slot} y="0" height={H} />}
          {width > 0 &&
            values.map((v, i) =>
              v ? <path key={i} data-bar="" className={i === mark ? 'pj-bar is-mark' : 'pj-bar'} data-on={i === shown || undefined} d={column(slot * i + (slot - bar) / 2, bar, Math.max(2, (v / max) * (H - TOP)))} /> : null,
            )}
        </svg>
      </div>
      <div className="pj-ticks" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t.at} style={{ left: `${((t.at + 0.5) / n) * 100}%` }} data-edge={n < 14 ? undefined : t.at === 0 ? 'start' : t.at === n - 1 ? 'end' : undefined}>
            {t.text}
          </span>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <tbody>
            {values.map((v, i) => (
              <tr key={i}>
                <th scope="row">{label(i)}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

// Горизонтальные полосы по убыванию: значения подписаны, наведение не нужно.
export function Ranked({ title, rows }: { title: string; rows: { key: string; name: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <figure className="pj-chart" data-chart={title}>
      <figcaption><h3>{title}</h3></figcaption>
      <ul className="pj-ranked">
        {rows.map((r) => (
          <li key={r.key}>
            <span>{r.name}</span>
            <svg width="100%" height="8" aria-hidden="true">
              <rect width={`${(r.value / max) * 100}%`} height="8" rx="4" />
            </svg>
            <b>{r.value}</b>
          </li>
        ))}
      </ul>
    </figure>
  )
}

const LEFT = 26 // колонка подписей «Пн, Ср, Пт», стоит вне прокрутки
const HEAD = 18

export function Heatmap({ days, counts }: { days: string[]; counts: number[] }) {
  const { cells, months, weeks } = heatmapGrid(days, counts)
  const [ref, width] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  // На узком экране сетка шире колонки: прокручивается сама, открыта на сегодняшней неделе.
  const step = Math.max(13, Math.floor((width - LEFT) / weeks))
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [width])
  const total = counts.reduce((s, v) => s + v, 0)
  const active = cells.filter((c) => c.count)
  const current = at === null ? null : cells[at]
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const week = Math.floor((e.clientX - r.left) / step)
    const weekday = Math.floor((e.clientY - r.top - HEAD) / step)
    const i = cells.findIndex((c) => c.week === week && c.weekday === weekday)
    if (i >= 0) setAt(i)
  }
  const key = (e: KeyboardEvent) => {
    const d = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key]
    if (!d) return
    e.preventDefault()
    setAt((i) => Math.max(0, Math.min(cells.length - 1, i === null ? cells.length - 1 : i + d)))
  }
  return (
    <figure className="pj-chart pj-year" data-chart="Год">
      <figcaption>
        <h2>Год</h2>
        <p className="pj-readout" aria-live="polite" data-readout="">
          {current ? (
            <>
              <b>{current.count}</b> {commitsWord(current.count)}, {ruDay(current.day, { day: 'numeric', month: 'long', year: 'numeric' })}
            </>
          ) : (
            <>
              <b>{total}</b> {commitsWord(total)} за 365 дней, дней с коммитами: {active.length}
            </>
          )}
        </p>
      </figcaption>
      <div ref={ref} className="pj-yearbox">
        <svg width={LEFT} height={HEAD + 7 * step} aria-hidden="true">
          {width > 0 &&
            ['Пн', 'Ср', 'Пт'].map((d, i) => (
              <text key={d} x={0} y={HEAD + (i * 2 + 1) * step - 4}>{d}</text>
            ))}
        </svg>
        <div
          ref={scroller}
          className="pj-scroll"
          tabIndex={0}
          role="group"
          aria-label={`Карта активности за год: всего ${total}. Стрелки выбирают день.`}
          onKeyDown={key}
          onBlur={() => setAt(null)}
        >
          {width > 0 && (
            <svg width={weeks * step} height={HEAD + 7 * step} aria-hidden="true" onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}>
              {months.map((m) => (
                <text key={m.week} x={m.week * step} y={11}>{m.label}</text>
              ))}
              {cells.map((c, i) => (
                <rect key={c.day} data-day={c.day} data-level={c.level} data-on={i === at || undefined} x={c.week * step} y={HEAD + c.weekday * step} width={step - 2} height={step - 2} rx={3} />
              ))}
            </svg>
          )}
        </div>
      </div>
      <p className="pj-legend" aria-hidden="true">
        меньше
        {[0, 1, 2, 3, 4].map((l) => (
          <i key={l} data-level={l} />
        ))}
        больше
      </p>
      <div className="sr-only">
        <table>
          <caption>Дни с коммитами за год</caption>
          <tbody>
            {active.map((c) => (
              <tr key={c.day}>
                <th scope="row">{ruDay(c.day, { day: 'numeric', month: 'long', year: 'numeric' })}</th>
                <td>{c.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

// Активность в строке списка: общий вид за 30 дней, точные значения на странице проекта.
export function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values)
  return (
    <svg className="pj-spark" viewBox={`0 0 ${values.length * 4} 24`} preserveAspectRatio="none" aria-hidden="true">
      {values.map((v, i) => {
        const h = v ? Math.max(3, (v / max) * 24) : 1
        return <rect key={i} x={i * 4} y={24 - h} width="3" height={h} data-empty={!v || undefined} />
      })}
    </svg>
  )
}
